import { describe, it, expect } from 'vitest'
import type { RichSpan } from '@kiny/engine'
import { parseCharacters } from './table'
import { matchSpeaker, colorizeLine } from './speaker'

const table = parseCharacters(
  '{"克里斯托弗":{},"阿黎娅":{"color":"#7fb3d5"},"林":{},"林然":{}}',
  { autoColor: true },
)
const t = (text: string, extra?: Partial<Extract<RichSpan, { text: string }>>): RichSpan => ({ text, ...extra })
/** 匹配到的角色全名（没匹配到 → null），旧断言写法的便捷包装。 */
const who = (spans: RichSpan[], tbl = table) => matchSpeaker(spans, tbl)?.name ?? null
const colorOf = (tbl: typeof table, name: string) => tbl.byName.get(name)?.color

describe('matchSpeaker', () => {
  it('认尖括号写法', () => {
    expect(who([t('<克里斯托弗> 我今天出门了。')])).toBe('克里斯托弗')
  })

  it('认冒号写法（全角与半角）', () => {
    expect(who([t('阿黎娅：外面在下雨。')])).toBe('阿黎娅')
    expect(who([t('阿黎娅:外面在下雨。')])).toBe('阿黎娅')
  })

  it('冒号写法取最长匹配', () => {
    expect(who([t('林然：走吧。')])).toBe('林然')
    expect(who([t('林：走吧。')])).toBe('林')
  })

  it('未声明的名字不触发', () => {
    expect(who([t('他说：走吧')])).toBeNull()
    expect(who([t('<随便什么> 文字')])).toBeNull()
    expect(who([t('时间：三点二十')])).toBeNull()
  })

  it('尖括号必须紧包名字', () => {
    expect(who([t('< 克里斯托弗> 台词')])).toBeNull()
    expect(who([t('<克里斯托弗 > 台词')])).toBeNull()
    expect(who([t('前缀<克里斯托弗> 台词')])).toBeNull()
  })

  it('空尖括号不触发', () => {
    expect(who([t('<> 台词')])).toBeNull()
  })

  it('标注只在行首生效', () => {
    expect(who([t('旁白。阿黎娅：台词')])).toBeNull()
  })

  it('首个 span 不是文本（break）/ 空行 → 不匹配', () => {
    expect(matchSpeaker([{ kind: 'break' }, t('阿黎娅：台词')], table)).toBeNull()
    expect(matchSpeaker([], table)).toBeNull()
  })

  it('空表恒不匹配', () => {
    expect(matchSpeaker([t('阿黎娅：台词')], parseCharacters(null, { autoColor: true }))).toBeNull()
  })

  it('标记长度含其后至多一个空格（半角 / 全角），没有空格时不多算', () => {
    expect(matchSpeaker([t('<阿黎娅> 台词')], table)!.markLength).toBe('<阿黎娅> '.length)
    expect(matchSpeaker([t('<阿黎娅>台词')], table)!.markLength).toBe('<阿黎娅>'.length)
    expect(matchSpeaker([t('<阿黎娅>　台词')], table)!.markLength).toBe('<阿黎娅>　'.length)
    expect(matchSpeaker([t('阿黎娅：台词')], table)!.markLength).toBe('阿黎娅：'.length)
    expect(matchSpeaker([t('阿黎娅: 台词')], table)!.markLength).toBe('阿黎娅: '.length)
  })
})

describe('简称参与匹配', () => {
  const tbl = parseCharacters('{"大虎":{"color":"red","abbr":"DH"},"阿黎娅":{}}', { autoColor: true })

  it('尖括号 / 全角冒号 / 半角冒号三条链路都认简称，且归一到全名', () => {
    expect(who([t('<DH> 喵呜呜~')], tbl)).toBe('大虎')
    expect(who([t('DH：喵呜呜~')], tbl)).toBe('大虎')
    expect(who([t('DH:喵呜呜~')], tbl)).toBe('大虎')
  })

  it('简称匹配到的颜色就是该角色的颜色', () => {
    expect(matchSpeaker([t('<DH> 喵')], tbl)!.color).toBe('red')
  })

  it('written 记的是正文里实际写的那个串', () => {
    expect(matchSpeaker([t('<DH> 喵')], tbl)!.written).toBe('DH')
    expect(matchSpeaker([t('<大虎> 喵')], tbl)!.written).toBe('大虎')
  })

  it('全名优先于简称：同一个串既是甲的全名又是乙的简称时判给甲', () => {
    const conflict = parseCharacters('{"林":{},"大虎":{"abbr":"林"}}', { autoColor: true })
    expect(who([t('<林> 台词')], conflict)).toBe('林')
    expect(who([t('林：台词')], conflict)).toBe('林')
  })

  it('两个角色撞同一简称时取声明顺序靠前者', () => {
    const dup = parseCharacters('{"大虎":{"abbr":"DH"},"东海":{"abbr":"DH"}}', { autoColor: true })
    expect(who([t('<DH> 台词')], dup)).toBe('大虎')
  })

  it('冒号写法的最长匹配跨全名与简称同池比较', () => {
    // 「大」是甲的简称、「大虎」是乙的全名——写「大虎：」时应判给乙（更长）。
    const mixed = parseCharacters('{"甲":{"abbr":"大"},"大虎":{}}', { autoColor: true })
    expect(who([t('大虎：台词')], mixed)).toBe('大虎')
    expect(who([t('大：台词')], mixed)).toBe('甲')
  })
})

describe('colorizeLine', () => {
  it('整行所有文本 span 着该角色的颜色，标记默认原样保留', () => {
    const line = [t('<克里斯托弗> 我'), t('今天', { bold: true })]
    const out = colorizeLine(line, table)
    expect(out[0]).toEqual({ text: '<克里斯托弗> 我', color: colorOf(table, '克里斯托弗') })
    expect(out[1]).toEqual({ text: '今天', bold: true, color: colorOf(table, '克里斯托弗') })
  })

  it('作者显式写的 color 不被覆盖', () => {
    const out = colorizeLine([t('阿黎娅：'), t('红字', { color: '#ff0000' })], table)
    expect(out[1]).toEqual({ text: '红字', color: '#ff0000' })
  })

  it('break span 原样保留', () => {
    const out = colorizeLine([t('阿黎娅：一'), { kind: 'break' }, t('二')], table)
    expect(out[1]).toEqual({ kind: 'break' })
    expect(out[2]).toEqual({ text: '二', color: '#7fb3d5' })
  })

  it('无匹配时返回同一引用（不制造无谓重渲染）', () => {
    const line = [t('这是旁白。')]
    expect(colorizeLine(line, table)).toBe(line)
  })

  it('匹配到但既无颜色也不必改写时返回同一引用', () => {
    // 旧 WebView（无自动色）+ showNames 默认真 + 写的就是全名 → 无事可做。
    const noColor = parseCharacters('{"甲":{}}', { autoColor: false })
    const line = [t('甲：台词')]
    expect(colorizeLine(line, noColor)).toBe(line)
  })

  it('不改原数组', () => {
    const line = [t('阿黎娅：台词')]
    colorizeLine(line, table)
    expect(line[0]).toEqual({ text: '阿黎娅：台词' })
  })
})

describe('标记的呈现（showNames）', () => {
  const hidden = parseCharacters(
    '{"options":{"showNames":false},"characters":{"大虎":{"color":"red","abbr":"DH"}}}',
    { autoColor: true },
  )
  const shown = parseCharacters('{"大虎":{"color":"red","abbr":"DH"}}', { autoColor: true })
  const head = (spans: RichSpan[], tbl: typeof shown) => {
    const out = colorizeLine(spans, tbl)[0]!
    return 'text' in out ? out.text : ''
  }

  it('showNames:false 下尖括号标记连同其后一个空格一并消失', () => {
    expect(head([t('<大虎> 喵呜呜~')], hidden)).toBe('喵呜呜~')
    expect(head([t('<DH> 喵呜呜~')], hidden)).toBe('喵呜呜~')
  })

  it('showNames:false 下冒号标记（全角 / 半角）同样消失', () => {
    expect(head([t('大虎：喵呜呜~')], hidden)).toBe('喵呜呜~')
    expect(head([t('大虎: 喵呜呜~')], hidden)).toBe('喵呜呜~')
  })

  it('标记后没有空格时不多吃一个字', () => {
    expect(head([t('<大虎>喵呜呜~')], hidden)).toBe('喵呜呜~')
    expect(head([t('大虎：喵')], hidden)).toBe('喵')
  })

  it('只吃一个空格——作者刻意写的第二个空格留着', () => {
    expect(head([t('<大虎>  喵')], hidden)).toBe(' 喵')
  })

  it('隐藏标记后颜色照常（只留颜色不留名字，正是这个功能的用意）', () => {
    const out = colorizeLine([t('<大虎> 喵呜呜~')], hidden)
    expect(out[0]).toEqual({ text: '喵呜呜~', color: 'red' })
  })

  it('标记占满首个 span 时该 span 变空串，后续 span 照常着色', () => {
    const out = colorizeLine([t('<大虎> '), t('喵', { bold: true })], hidden)
    expect(out[0]).toEqual({ text: '', color: 'red' })
    expect(out[1]).toEqual({ text: '喵', bold: true, color: 'red' })
  })

  it('showNames:true 下简称归一到全名，尖括号 / 冒号 / 空格原样保留', () => {
    expect(head([t('<DH> 喵呜呜~')], shown)).toBe('<大虎> 喵呜呜~')
    expect(head([t('DH：喵呜呜~')], shown)).toBe('大虎：喵呜呜~')
    expect(head([t('DH: 喵呜呜~')], shown)).toBe('大虎: 喵呜呜~')
  })

  it('showNames:true 下写全名的标注原样不动', () => {
    expect(head([t('<大虎> 喵呜呜~')], shown)).toBe('<大虎> 喵呜呜~')
  })

  it('未匹配的行在 showNames:false 下一字不改', () => {
    const line = [t('他说：走吧')]
    expect(colorizeLine(line, hidden)).toBe(line)
  })
})
