import { describe, it, expect } from 'vitest'
import { parseCharacters, slotColor, slotHexApprox, SLOT_HUES } from './table'

const auto = (hue: number) => `oklch(from var(--kiny-text) l 0.11 ${hue})`
/** 取某角色的生效颜色（不存在的角色返回 undefined，与「有这个角色但没颜色」区分开靠 byName.has）。 */
const colorOf = (t: ReturnType<typeof parseCharacters>, name: string) => t.byName.get(name)?.color

describe('parseCharacters', () => {
  it('按声明顺序分配八个色相槽', () => {
    const t = parseCharacters('{"甲":{},"乙":{},"丙":{}}', { autoColor: true })
    expect([...t.byName.keys()]).toEqual(['甲', '乙', '丙'])
    expect(colorOf(t, '甲')).toBe(auto(0))
    expect(colorOf(t, '乙')).toBe(auto(45))
    expect(colorOf(t, '丙')).toBe(auto(90))
  })

  it('第九个角色起循环复用槽位', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    const t = parseCharacters(JSON.stringify(Object.fromEntries(names.map((n) => [n, {}]))), { autoColor: true })
    expect(colorOf(t, 'i')).toBe(colorOf(t, 'a'))
    expect(colorOf(t, 'h')).toBe(auto(315))
  })

  it('作者写死的 color 覆盖自动分配，且照常占一个槽位', () => {
    const t = parseCharacters('{"甲":{"color":"#7fb3d5"},"乙":{}}', { autoColor: true })
    expect(colorOf(t, '甲')).toBe('#7fb3d5')
    expect(colorOf(t, '乙')).toBe(auto(45))
  })

  it('不支持相对颜色时，没写死颜色的角色留在表里但不带颜色（标记隐藏 / 简称与颜色无关）', () => {
    const t = parseCharacters('{"甲":{"color":"#7fb3d5"},"乙":{}}', { autoColor: false })
    expect(colorOf(t, '甲')).toBe('#7fb3d5')
    expect(t.byName.has('乙')).toBe(true)
    expect(colorOf(t, '乙')).toBeUndefined()
  })

  it('缺失 / 空 / 非法 JSON / 非对象顶层 → 空表，不抛', () => {
    const bads: (string | null | undefined)[] = [null, undefined, '', '   ', '{', '[]', '"x"', '42', 'null']
    for (const bad of bads) {
      expect(parseCharacters(bad, { autoColor: true }).byName.size).toBe(0)
    }
  })

  it('值形状不对的条目被丢弃，其余照常', () => {
    const t = parseCharacters('{"甲":"红","乙":{},"丙":null,"丁":{"color":42}}', { autoColor: true })
    expect([...t.byName.keys()]).toEqual(['乙', '丁'])
    // 丁 的 color 非字符串 → 当作没写，走自动分配；槽位按保留下来的顺序
    expect(colorOf(t, '乙')).toBe(auto(0))
    expect(colorOf(t, '丁')).toBe(auto(45))
  })

  it('名字含 < > : ： 或换行的条目被丢弃', () => {
    const t = parseCharacters('{"a<b":{},"a>b":{},"a:b":{},"a：b":{},"a\\nb":{},"好":{}}', { autoColor: true })
    expect([...t.byName.keys()]).toEqual(['好'])
  })

  it('空名字被丢弃', () => {
    expect(parseCharacters('{"":{}}', { autoColor: true }).byName.size).toBe(0)
  })

  it('color 为空串 / 纯空白当作没写', () => {
    const t = parseCharacters('{"甲":{"color":"   "}}', { autoColor: true })
    expect(colorOf(t, '甲')).toBe(auto(0))
  })
})

describe('两种顶层形状', () => {
  const FLAT = '{"大虎":{"color":"red"},"阿黎娅":{}}'
  const NESTED = '{"options":{"showNames":false},"characters":{"大虎":{"color":"red"},"阿黎娅":{}}}'

  it('两种形状解析出同一张角色表（判据是顶层有没有 characters 键）', () => {
    const flat = parseCharacters(FLAT, { autoColor: true })
    const nested = parseCharacters(NESTED, { autoColor: true })
    expect([...nested.byName.entries()]).toEqual([...flat.byName.entries()])
  })

  it('扁平形状的 showNames 恒为默认真', () => {
    expect(parseCharacters(FLAT, { autoColor: true }).showNames).toBe(true)
  })

  it('两层形状读出作品级 showNames', () => {
    expect(parseCharacters(NESTED, { autoColor: true }).showNames).toBe(false)
    expect(parseCharacters('{"options":{"showNames":true},"characters":{"甲":{}}}', { autoColor: true }).showNames).toBe(true)
  })

  it('options 形状不对 → 回落默认，作品照常读', () => {
    const bads = [
      '{"options":42,"characters":{"甲":{}}}',
      '{"options":{"showNames":"false"},"characters":{"甲":{}}}',
      '{"options":null,"characters":{"甲":{}}}',
      '{"characters":{"甲":{}}}',
    ]
    for (const bad of bads) {
      const t = parseCharacters(bad, { autoColor: true })
      expect(t.showNames).toBe(true)
      expect(t.byName.has('甲')).toBe(true)
    }
  })

  it('characters 不是对象 → 没有角色，但 options 照读', () => {
    const t = parseCharacters('{"options":{"showNames":false},"characters":42}', { autoColor: true })
    expect(t.byName.size).toBe(0)
    expect(t.showNames).toBe(false)
  })

  it('保留名 characters / options 不能作角色名——两种形状下一视同仁', () => {
    // 扁平形状里写 "options" 会让作者以为设了选项；两层形状里写它则会与设置块同名。
    const flat = parseCharacters('{"options":{},"甲":{}}', { autoColor: true })
    expect([...flat.byName.keys()]).toEqual(['甲'])
    const nested = parseCharacters('{"characters":{"characters":{},"options":{},"甲":{}}}', { autoColor: true })
    expect([...nested.byName.keys()]).toEqual(['甲'])
  })
})

describe('简称', () => {
  it('解析出 简称 → 全名 的索引', () => {
    const t = parseCharacters('{"大虎":{"abbr":"DH"},"阿黎娅":{}}', { autoColor: true })
    expect(t.byName.get('大虎')?.abbr).toBe('DH')
    expect(t.byAbbr.get('DH')).toBe('大虎')
    expect(t.byAbbr.size).toBe(1)
  })

  it('简称撞上某个角色的全名 → 全名优先，该简称不入索引', () => {
    const t = parseCharacters('{"林":{},"大虎":{"abbr":"林"}}', { autoColor: true })
    expect(t.byAbbr.has('林')).toBe(false)
    // 顺序反过来也一样：判据是「是不是某个全名」，与声明先后无关。
    const t2 = parseCharacters('{"大虎":{"abbr":"林"},"林":{}}', { autoColor: true })
    expect(t2.byAbbr.has('林')).toBe(false)
  })

  it('两个角色撞同一简称 → 先声明者胜，后者的简称失效', () => {
    const t = parseCharacters('{"大虎":{"abbr":"DH"},"东海":{"abbr":"DH"}}', { autoColor: true })
    expect(t.byAbbr.get('DH')).toBe('大虎')
  })

  it('空 / 纯空白 / 含禁用字符的简称当作没写', () => {
    const t = parseCharacters('{"甲":{"abbr":""},"乙":{"abbr":"  "},"丙":{"abbr":"a:b"},"丁":{"abbr":42}}', { autoColor: true })
    expect(t.byAbbr.size).toBe(0)
    expect(t.byName.get('甲')?.abbr).toBeUndefined()
  })

  it('纯数字简称合法（纯数字的限制只针对角色名——那是 JSON 键的排序性质，简称是值）', () => {
    const t = parseCharacters('{"甲":{"abbr":"7"}}', { autoColor: true })
    expect(t.byAbbr.get('7')).toBe('甲')
  })
})

describe('槽位配色', () => {
  it('slotColor 循环取八个色相，编辑器取色器的起始 hex 与之一一对应', () => {
    expect(SLOT_HUES).toHaveLength(8)
    expect(slotColor(0)).toBe(slotColor(8))
    expect(slotHexApprox(0)).toBe(slotHexApprox(8))
    // 八个近似色互不相同——重了就说明它们不是从八个不同色相算出来的。
    expect(new Set(SLOT_HUES.map((_, i) => slotHexApprox(i))).size).toBe(8)
  })
})
