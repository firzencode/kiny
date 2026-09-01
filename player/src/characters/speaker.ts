import type { RichSpan } from '@kiny/engine'
import type { CharacterTable } from './table'

/** 首个 span 的文本；首个 span 不是文本 span（或空行）时返回 null。 */
function headText(spans: readonly RichSpan[]): string | null {
  const first = spans[0]
  return first !== undefined && 'text' in first ? first.text : null
}

/** 认作「标记与台词之间那一个空格」的字符：半角空格与全角空格。 */
const ONE_SPACE = /^[ 　]/

/** 行首说话人标记的匹配结果。 */
export interface SpeakerMatch {
  /** 角色全名（正文里写的若是简称，这里已归一）。 */
  name: string
  /** 该角色的生效颜色；缺席 = 不着色（标记仍照 `showNames` 处理）。 */
  color?: string
  /** 正文里**实际写的**那个串——全名或简称。 */
  written: string
  /** 标记在首个文本 span 里占的字符数：含 `<>` / 冒号，以及其后至多一个空格。 */
  markLength: number
  /** 名字那一段在首个 span 文本里的起始下标（尖括号写法为 1，冒号写法为 0）。 */
  nameStart: number
}

/** 查一个正文里写的串：先全名、后简称（全名优先已在建表时解掉，这里只是查表顺序）。 */
function lookup(table: CharacterTable, written: string): string | null {
  if (table.byName.has(written)) return written
  return table.byAbbr.get(written) ?? null
}

/**
 * 认出行首的说话人标注，返回匹配详情；无标注或未声明 → null。
 *
 * 两种写法形状完全不同、识别时互不干扰，作者可混用：
 * - 尖括号 `<名字>`：尖括号紧包名字（名字前后无空格），精确匹配，不存在歧义。
 * - 冒号 `名字：` / `名字:`：多个名字有前缀包含关系时（声明了「林」又声明了「林然」）取最长匹配。
 *
 * **简称与全名完全等价地参与匹配**，两条链路一视同仁。简称越短越容易与普通正文撞上
 * （`DH：` 出现在正文里的概率高于「大虎：」），那由作者选串负责。
 *
 * **只有声明过的名字才触发**——这条让整个功能不需要任何新的转义规则：正文里的「他说：」
 * 「时间：三点二十」一概不匹配。冒号在 Kin 里本就没有特殊含义，本模块也不给它特殊含义。
 */
export function matchSpeaker(spans: readonly RichSpan[], table: CharacterTable): SpeakerMatch | null {
  if (table.byName.size === 0) return null
  const head = headText(spans)
  if (head === null) return null

  const hit = (written: string, name: string, markEnd: number, nameStart: number): SpeakerMatch => {
    // 标记后紧跟的一个空格算进标记：隐藏时不带走它，每行台词都会平白缩进一格。
    // 边界：只看**首个 span 之内**。`<大虎><b> 喵</b>` 这类把空格写进下一个 span 的写法，
    // 隐藏后会剩那一格——正常写法（空格紧跟在标记后、同一个 span 里）不受影响。
    const space = ONE_SPACE.test(head.slice(markEnd)) ? 1 : 0
    const { color } = table.byName.get(name)!
    return { name, ...(color !== undefined ? { color } : {}), written, markLength: markEnd + space, nameStart }
  }

  // 尖括号：取第一个 `>` 之前的那段查表。天然要求紧包——名字前后有空格就查不到。
  if (head.startsWith('<')) {
    const close = head.indexOf('>')
    if (close > 1) {
      const written = head.slice(1, close)
      const name = lookup(table, written)
      if (name !== null) return hit(written, name, close + 1, 1)
    }
    return null
  }

  // 冒号：遍历取最长匹配。全名与简称同池比较（建表时已保证两者不撞），角色表规模是个位
  // 数量级，逐条比对足够。
  let written = ''
  let name = ''
  for (const [candidate, full] of writtenNames(table)) {
    if (candidate.length <= written.length) continue
    if (head.startsWith(`${candidate}：`) || head.startsWith(`${candidate}:`)) {
      written = candidate
      name = full
    }
  }
  if (written === '') return null
  return hit(written, name, written.length + 1, 0)
}

/** 正文里所有可写的串 → 其角色全名：先全名（保序），后简称。 */
function* writtenNames(table: CharacterTable): Generator<readonly [string, string]> {
  for (const name of table.byName.keys()) yield [name, name]
  for (const [abbr, name] of table.byAbbr) yield [abbr, name]
}

/**
 * 标记按作品设定改写后的行首文本；null = 不必改写。
 *
 * - `showNames: false` → 整个标记连同其后那一个空格一并去掉，读者只看到台词本身。
 * - 写的是简称 → **归一到全名**：作者少打字，读者读到的始终是角色的正式名字。
 *   只换名字那一段，尖括号 / 冒号 / 空格原样保留。
 */
function rewriteHead(head: string, m: SpeakerMatch, showNames: boolean): string | null {
  if (!showNames) return head.slice(m.markLength)
  if (m.written === m.name) return null
  return head.slice(0, m.nameStart) + m.name + head.slice(m.nameStart + m.written.length)
}

/**
 * 给一行 spans 按说话人上色、并按作品设定改写行首标记：匹配成功则该行**所有**尚无颜色的
 * 文本 span 着该角色的颜色，首个 span 的标记按 `showNames` 隐藏、或把简称归一成全名。
 *
 * **作者的显式指定优先**：span 已经带 `<color=…>` 时保留作者写的颜色，自动着色只填补空缺。
 *
 * 无匹配、或匹配了但既没有颜色也不必改写（`showNames: true` + 写的就是全名 + 该角色没分到
 * 颜色）时返回**同一引用**——渲染路径上反复调用，不该制造无谓的重渲染。
 */
export function colorizeLine(spans: RichSpan[], table: CharacterTable): RichSpan[] {
  const m = matchSpeaker(spans, table)
  if (m === null) return spans
  const head = rewriteHead(headText(spans)!, m, table.showNames)
  if (head === null && m.color === undefined) return spans
  return spans.map((s, i) => {
    if (!('text' in s)) return s
    const text = i === 0 && head !== null ? head : s.text
    const color = s.color ?? m.color
    if (text === s.text && color === s.color) return s
    return { ...s, text, ...(color !== undefined ? { color } : {}) }
  })
}
