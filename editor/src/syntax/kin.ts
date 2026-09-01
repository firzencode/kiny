/**
 * Kin 语言的行级语义 tokenizer + 节点解析。纯函数，editor 的语义着色与节点导航共用。
 *
 * 设计取向：宽容而非严格——这是「着色 + 导航」用的轻量分词，不是第二个 parser。
 * 真正的语法/语义判定由 @kiny/engine 的 parse/analyze 负责（见 validate.ts）。
 * 因此这里只求「看起来对、拼回原文一字不差」，不追求与 engine 语法 100% 同构。
 */

export interface Token {
  cls: string
  text: string
}

export interface NodeInfo {
  name: string
  line: number // 1-based
  diverts: number // 节点体内 -> 的出现次数（含其子节点体内的）
}

/**
 * 大纲的一行：节点或子节点。
 *
 * 与 `NodeInfo` 分开而不是给它加字段——`parseNodes` 的三个消费方（大纲之外还有补全的
 * 作用域判定、AI 的 `readNode` 切片）都建立在「相邻两项之间就是一个节点体」之上，
 * 把子节点混进那份列表会让节点体在第一个子节点处被截断、作用域判定落到子节点名上。
 */
export interface OutlineItem {
  name: string
  kind: 'knot' | 'stitch'
  /** 子节点的宿主节点名；节点自身为 null（没有上级节点的孤儿子节点亦为 null）。 */
  parent: string | null
  line: number // 1-based
  /**
   * 该行名下的 `->` 出现次数。节点算到下一个**节点**头为止（故含其子节点体内的），
   * 子节点算到下一个任意头为止。两者答的都是「这一行底下一共几处跳转」。
   */
  diverts: number
}

const KEYWORD = /^(let|true|false|null|END)$/
const FUNC = /^(random|shuffle|cycle|seq|once|turns_since|turns)$/

/** 一段「纯文本/表达式」里的行内 token：内联富文本标签 / 字符串 / 插值 / 跳转 / 选项括号 / 命令 / 标识符 / 数字。 */
function inlineTokens(s: string): Token[] {
  const out: Token[] = []
  // 富文本标签放最前、优先匹配：仅当 < 后构成合法标签（§3.6）才识别，否则裸 < 落入正文（如 1 < 2）。
  const re =
    /(<\/?(?:b|i|u|s|color|size|font|class)(?:=[^>]*)?>|<br\s*\/?>|<pause(?:=\d+)?\s*\/?>)|("(?:[^"\\]|\\.)*")|(\{[^}]*\})|(->\s*[^\s[\](){}]+)|(\[[^\]]*\])|(@[A-Za-z_]\w*)|([A-Za-z_]\w*)|(\d+(?:\.\d+)?)/g
  let m: RegExpExecArray | null
  let last = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ cls: 't-text', text: s.slice(last, m.index) })
    if (m[1]) out.push({ cls: 't-tag', text: m[1] })
    else if (m[2]) out.push({ cls: 't-string', text: m[2] })
    else if (m[3]) {
      out.push({ cls: 't-interp', text: '{' })
      for (const t of inlineTokens(m[3].slice(1, -1))) out.push(t)
      out.push({ cls: 't-interp', text: '}' })
    } else if (m[4]) out.push({ cls: 't-divert', text: m[4] })
    else if (m[5]) out.push({ cls: 't-bracket', text: m[5] })
    else if (m[6]) out.push({ cls: 't-command', text: m[6] })
    else if (m[7])
      out.push({ cls: KEYWORD.test(m[7]) ? 't-keyword' : FUNC.test(m[7]) ? 't-interp' : 't-text', text: m[7] })
    else if (m[8]) out.push({ cls: 't-num', text: m[8] })
    last = re.lastIndex
  }
  if (last < s.length) out.push({ cls: 't-text', text: s.slice(last) })
  return out
}

export function tokenizeLine(raw: string): Token[] {
  if (raw.length === 0) return []
  const tokens: Token[] = []
  let rest = raw

  // 行尾注释（粗略：不在字符串中途切）
  let comment: string | null = null
  const ci = rest.indexOf('//')
  if (ci >= 0 && !/"[^"]*$/.test(rest.slice(0, ci))) {
    comment = rest.slice(ci)
    rest = rest.slice(0, ci)
  }
  if (raw.trim().startsWith('//')) return [{ cls: 't-comment', text: raw }]

  // 前导分支深度符 >
  const dm = rest.match(/^(\s*(?:>\s*)+)/)
  if (dm) {
    tokens.push({ cls: 'depth-guide', text: dm[1] })
    rest = rest.slice(dm[1].length)
  } else {
    const wm = rest.match(/^\s+/)
    if (wm) {
      tokens.push({ cls: 't-text', text: wm[0] })
      rest = rest.slice(wm[0].length)
    }
  }

  const t = rest.trimStart()
  const pad = rest.slice(0, rest.length - t.length)
  if (pad) tokens.push({ cls: 't-text', text: pad })

  const push = (cls: string, text: string) => tokens.push({ cls, text })
  const tail = () => {
    if (comment) push('t-comment', comment)
    return tokens
  }

  // 节点头 === name ===
  const nh = t.match(/^(===)(\s*)(.*?)(\s*)(===)\s*$/)
  if (nh) {
    push('t-node-d', nh[1])
    if (nh[2]) push('t-text', nh[2])
    push('t-node', nh[3])
    if (nh[4]) push('t-text', nh[4])
    push('t-node-d', nh[5])
    return tail()
  }
  // 子节点 = name
  const sh = t.match(/^(=\s+)(.*)$/)
  if (sh) {
    push('t-node-d', sh[1])
    push('t-node', sh[2])
    return tail()
  }
  // 选项标记 * +
  const cm = t.match(/^([*+]\s?)/)
  if (cm) {
    push('t-marker', cm[1])
    for (const x of inlineTokens(t.slice(cm[1].length))) tokens.push(x)
    return tail()
  }
  // 逻辑行 ~ ~~~
  const lm = t.match(/^(~~~|~)(\s?)/)
  if (lm) {
    push('t-logic', lm[1] + lm[2])
    for (const x of inlineTokens(t.slice(lm[0].length))) tokens.push(x)
    return tail()
  }
  // 其它（命令 @ / 普通正文）统一走行内分词
  for (const x of inlineTokens(t)) tokens.push(x)
  return tail()
}

/**
 * 节点头 `=== 名 ===`：左右各**恰好** 3 个等号（引擎对 2 / 4 个当场报错），行首可有缩进
 * （引擎是先 trim 整行再判的）。中段捕获后再按下面的 `knotName` 剥参数签名。
 */
const KNOT_HEAD_RE = /^\s*===\s*(.+?)\s*===\s*$/
/** 子节点头 `= 名`：trim 后恰好一个等号打头（两个及以上是节点头的形状），名字非空。 */
const STITCH_HEAD_RE = /^\s*=(?!=)\s*(\S.*?)\s*$/

/**
 * 节点头中段 → 节点名，剥掉参数签名。
 *
 * 口径与引擎的 `parseNameAndParams` 一致：有 `(` 且中段以 `)` 收尾时取 `(` 之前，否则整段
 * 就是名字。**必须一致**——大纲显示的名字若与引擎的 `knot.name` 对不上，凡是「拿大纲上的
 * 名字去符号表 / AST 里查」的功能都会静默落空（补全查不到该节点的局部变量、按名读节点报
 * 「节点不存在」）。有属性测试逐份源码钉住两侧相同。
 */
function knotName(middle: string): string {
  const paren = middle.indexOf('(')
  return paren !== -1 && middle.endsWith(')') ? middle.slice(0, paren) : middle
}

/**
 * 扫出大纲的全部行（节点 + 子节点）。行级、宽容：不引入解析器，作者敲一半时大纲不该消失。
 */
export function parseOutline(src: string): OutlineItem[] {
  const lines = src.split('\n')
  const items: OutlineItem[] = []
  let currentKnot: string | null = null
  lines.forEach((ln, i) => {
    const k = ln.match(KNOT_HEAD_RE)
    if (k) {
      currentKnot = knotName(k[1])
      items.push({ name: currentKnot, kind: 'knot', parent: null, line: i + 1, diverts: 0 })
      return
    }
    const st = ln.match(STITCH_HEAD_RE)
    if (st) items.push({ name: st[1], kind: 'stitch', parent: currentKnot, line: i + 1, diverts: 0 })
  })
  items.forEach((n, idx) => {
    // 节点算到下一个**节点**头（故含其子节点）；子节点算到下一个任意头。
    const next = n.kind === 'knot'
      ? items.slice(idx + 1).find((x) => x.kind === 'knot')
      : items[idx + 1]
    const end = next ? next.line - 1 : lines.length
    let d = 0
    for (let k = n.line; k < end; k++) {
      const mm = lines[k].match(/->/g)
      if (mm) d += mm.length
    }
    n.diverts = d
  })
  return items
}

/**
 * 节点（不含子节点）。大纲之外的消费方用这一份：补全按它判断光标落在哪个节点里、
 * AI 的 `readNode` 按相邻两项的行号切节点体——两者都要求「相邻两项之间就是一个节点体」。
 */
export function parseNodes(src: string): NodeInfo[] {
  return parseOutline(src)
    .filter((n) => n.kind === 'knot')
    .map(({ name, line, diverts }) => ({ name, line, diverts }))
}
