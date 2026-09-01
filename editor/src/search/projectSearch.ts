/**
 * 项目级搜索 / 替换的算法层——纯函数，不碰 React、不碰引擎。
 *
 * 逐行匹配（而非整份文件一把梭）有两个理由：结果天然带行号，点一条就能跳；以及**把用户
 * 自己写的正则的回溯规模封在一行之内**。JS 正则没有超时机制，一条 `(a+)+b` 跑起来就冻住
 * 主线程，逐行使最坏情况从「整份文件」降到「一行」。代价是不支持跨行匹配，界面上也就
 * 不提供任何暗示跨行可用的东西。
 */

export interface SearchOptions {
  caseSensitive: boolean
  wholeWord: boolean
  regex: boolean
}

export interface Match {
  path: string
  /** 1 起行号 */
  line: number
  /** 该行内的 0 起列（不是全文偏移——逐行匹配，行内寻址） */
  col: number
  length: number
  /** 整行原文，结果列表呈现用 */
  text: string
}

export interface SearchOutcome {
  matches: Match[]
  /** 模式非法时的人话消息；非 null 时 matches 为空 */
  error: string | null
  /** 命中上限或时间预算而中止；两道闸都不静默，界面须如实说 */
  truncated: 'limit' | 'time' | null
}

export interface SearchLimits {
  maxMatches?: number
  timeBudgetMs?: number
  /** 取当前时刻，默认 Date.now；注入以便测试超时路径 */
  now?: () => number
}

const DEFAULT_MAX_MATCHES = 2000
const DEFAULT_TIME_BUDGET_MS = 400

const WORD_EDGE = /[A-Za-z0-9_]/

/**
 * 全词开关在此刻是否有意义。
 *
 * JS 正则的 `\b` 定义在 `[A-Za-z0-9_]` 上，中日韩文字全属「非词字符」：`\b码头\b` 的左边界
 * 要求前一个字符是词字符，前面是「的」时不成立。也就是说对中文词，这个开关不是「更严」，
 * 而是**反向失效**——开着它几乎搜不到东西，而作者会以为「这个词在项目里不存在」。
 * 正则模式下一律不适用：作者要词边界直接写 `\b` 即可，不必经这个开关。
 */
export function wholeWordApplicable(query: string, regex: boolean): boolean {
  if (regex || query === '') return false
  return WORD_EDGE.test(query[0]!) && WORD_EDGE.test(query[query.length - 1]!)
}

/** 正则元字符转义，供字面模式统一走正则匹配路径（不维护第二套扫描器）。 */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 按开关编译模式；非法正则以 Error 抛出，由调用方转成 outcome.error。
 *
 * 先试 `u` 标志——没有它，`.` 之类会把星平面字符（emoji 等）切成半个代理对，算出的
 * 列与长度就落在字符中间。但 `u` 同时收紧了转义规则（`\-` 这种在别处能用的写法会变非法），
 * 所以带 `u` 编译不过就退回不带，只有两次都不过才算模式真的有错。
 */
function compile(query: string, opts: SearchOptions): RegExp {
  let body = opts.regex ? query : escapeRegExp(query)
  if (opts.wholeWord && wholeWordApplicable(query, opts.regex)) body = `\\b(?:${body})\\b`
  const base = opts.caseSensitive ? 'g' : 'gi'
  try {
    return new RegExp(body, base + 'u')
  } catch {
    return new RegExp(body, base)
  }
}

export function searchProject(
  files: readonly { path: string; source: string }[],
  query: string,
  opts: SearchOptions,
  limits: SearchLimits = {},
): SearchOutcome {
  if (query === '') return { matches: [], error: null, truncated: null }

  let re: RegExp
  try {
    re = compile(query, opts)
  } catch (err) {
    return { matches: [], error: err instanceof Error ? err.message : String(err), truncated: null }
  }

  const maxMatches = limits.maxMatches ?? DEFAULT_MAX_MATCHES
  const timeBudgetMs = limits.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS
  const now = limits.now ?? Date.now
  const started = now()

  const matches: Match[] = []
  let truncated: SearchOutcome['truncated'] = null

  outer: for (const file of files) {
    const lines = file.source.split('\n')
    for (let i = 0; i < lines.length; i++) {
      if (now() - started > timeBudgetMs) {
        truncated = 'time'
        break outer
      }
      const text = lines[i]!
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(text)) !== null) {
        matches.push({ path: file.path, line: i + 1, col: m.index, length: m[0].length, text })
        if (matches.length >= maxMatches) {
          truncated = 'limit'
          break outer
        }
        // 零宽匹配（`x*` / `(?=a)` / `^`）不推进 lastIndex，不手动加一就死循环、冻住界面。
        if (m[0].length === 0) re.lastIndex += 1
      }
    }
  }

  return { matches, error: null, truncated }
}

/**
 * 把一份文件里的若干命中替换成同一段文本，返回新全文。
 *
 * 替换文本一律**按字面插入**：`String.prototype.replace(re, s)` 会把 `s` 里的 `$&` / `$1` /
 * `` $` `` / `$$` 当占位符展开，作者想把「$5」换成「五块钱」时 `$5` 会被吃成一个不存在的
 * 捕获组、静默变成空串。所以这里按区间手工拼接，不经 replace。
 *
 * 同一行内多处按起点**降序**应用——升序的话前一次替换会让后面的偏移全部失效。
 *
 * **写前校验**：只改「该行现在的原文仍与命中记录里的 `text` 逐字相同」的行，对不上就整行
 * 跳过。命中记录是某一刻搜出来的，从那之后缓冲随时可能变（上一次替换、作者继续敲字、
 * 外部同步）；拿着过期的列去切字符串会把正文截掉一截，而且不报错。列算得对不对不靠推理、
 * 靠比对。
 */
export function applyReplace(source: string, matches: readonly Match[], replacement: string): string {
  if (matches.length === 0) return source
  const lines = source.split('\n')
  const byLine = new Map<number, Match[]>()
  for (const m of matches) {
    const bucket = byLine.get(m.line)
    if (bucket) bucket.push(m)
    else byLine.set(m.line, [m])
  }
  for (const [line, group] of byLine) {
    const idx = line - 1
    if (idx < 0 || idx >= lines.length) continue
    let text = lines[idx]!
    if (text !== group[0]!.text) continue // 这一行已经不是搜到它时的样子了，不动
    for (const m of [...group].sort((a, b) => b.col - a.col)) {
      text = text.slice(0, m.col) + replacement + text.slice(m.col + m.length)
    }
    lines[idx] = text
  }
  return lines.join('\n')
}

/** 命中按文件分组，组内保持原顺序（行号升序、同行按列升序）。呈现层用。 */
export function groupMatchesByFile(matches: readonly Match[]): { path: string; items: Match[] }[] {
  const out: { path: string; items: Match[] }[] = []
  const index = new Map<string, Match[]>()
  for (const m of matches) {
    let bucket = index.get(m.path)
    if (bucket === undefined) {
      bucket = []
      index.set(m.path, bucket)
      out.push({ path: m.path, items: bucket })
    }
    bucket.push(m)
  }
  return out
}
