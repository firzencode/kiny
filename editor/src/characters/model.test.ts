import { describe, it, expect } from 'vitest'
import { parseRows, formatRows, nameIssue, abbrIssue, canCommit, DEFAULT_OPTIONS, type CharacterRow } from './model'

describe('parseRows', () => {
  it('保序读出角色与颜色', () => {
    expect(parseRows('{"甲":{},"乙":{"color":"#7fb3d5"}}')).toEqual({
      ok: true,
      rows: [{ name: '甲', color: '', abbr: '' }, { name: '乙', color: '#7fb3d5', abbr: '' }],
      options: DEFAULT_OPTIONS,
    })
  })

  it('空文本 = 空表（刚新建的文件也能开 GUI）', () => {
    expect(parseRows('')).toEqual({ ok: true, rows: [], options: DEFAULT_OPTIONS })
    expect(parseRows('   \n')).toEqual({ ok: true, rows: [], options: DEFAULT_OPTIONS })
    expect(parseRows('{}')).toEqual({ ok: true, rows: [], options: DEFAULT_OPTIONS })
  })

  it('非法 JSON / 非对象顶层 → 不 ok（GUI 停用，绝不猜着写回）', () => {
    expect(parseRows('{坏').ok).toBe(false)
    expect(parseRows('[]').ok).toBe(false)
    expect(parseRows('"x"').ok).toBe(false)
    expect(parseRows('null').ok).toBe(false)
  })

  it('值形状不对 / 有不认识的字段 → 不 ok（不能把作者手写的东西覆盖掉）', () => {
    expect(parseRows('{"甲":"红"}').ok).toBe(false)
    expect(parseRows('{"甲":{"色":"红"}}').ok).toBe(false)
    expect(parseRows('{"甲":{"color":42}}').ok).toBe(false)
  })
})

describe('两层形状与新字段', () => {
  it('读出简称', () => {
    const r = parseRows('{"大虎":{"color":"red","abbr":"DH"}}')
    expect(r.ok && r.rows).toEqual([{ name: '大虎', color: 'red', abbr: 'DH' }])
  })

  it('读出两层形状的角色与作品级选项', () => {
    const r = parseRows('{"options":{"showNames":false},"characters":{"大虎":{"abbr":"DH"}}}')
    expect(r.ok && r.rows).toEqual([{ name: '大虎', color: '', abbr: 'DH' }])
    expect(r.ok && r.options).toEqual({ showNames: false })
  })

  it('两层形状缺 options → 默认', () => {
    const r = parseRows('{"characters":{"甲":{}}}')
    expect(r.ok && r.options).toEqual(DEFAULT_OPTIONS)
  })

  it('扁平形状里漏写 characters 那层 → 不 ok，且提示说清 options 是保留名（不是「不认识的字段」）', () => {
    const r = parseRows('{"options":{"showNames":false},"大虎":{}}')
    expect(r.ok).toBe(false)
    expect(!r.ok && r.reason).toMatch(/保留名/)
  })

  /**
   * 上面那条提示只针对「漏写 characters 那层」。作者**真把角色命名成 options** 时不能拦下整表——
   * 那种名字要走行内的 nameIssue 就地改掉，锁死整表会让作者陷进一个改不动的页面（同 canCommit）。
   */
  it('角色真叫 options（只带角色字段）→ 照常打开 GUI，交给行内的 nameIssue 提示', () => {
    for (const src of ['{"options":{}}', '{"大虎":{},"options":{}}', '{"options":{"color":"red"}}']) {
      expect(parseRows(src).ok, src).toBe(true)
    }
    expect(nameIssue('options', [{ name: 'options', color: '', abbr: '' }], 0)?.level).toBe('error')
  })

  it('两层形状里 characters / options / 顶层多余键形状不对 → 不 ok（绝不猜着写回）', () => {
    expect(parseRows('{"characters":42}').ok).toBe(false)
    expect(parseRows('{"characters":{},"options":42}').ok).toBe(false)
    expect(parseRows('{"characters":{},"options":{"showNames":"no"}}').ok).toBe(false)
    expect(parseRows('{"characters":{},"options":{"未知":1}}').ok).toBe(false)
    expect(parseRows('{"characters":{},"别的":1}').ok).toBe(false)
  })

  it('默认选项写扁平形状，非默认才写两层', () => {
    const rows: CharacterRow[] = [{ name: '大虎', color: '', abbr: 'DH' }]
    expect(formatRows(rows)).toBe('{\n  "大虎": {\n    "abbr": "DH"\n  }\n}\n')
    expect(formatRows(rows, { showNames: false }))
      .toBe('{\n  "options": {\n    "showNames": false\n  },\n  "characters": {\n    "大虎": {\n      "abbr": "DH"\n    }\n  }\n}\n')
  })

  it('两层形状往返幂等', () => {
    const src = formatRows([{ name: '大虎', color: 'red', abbr: 'DH' }], { showNames: false })
    const r = parseRows(src)
    expect(r.ok && formatRows(r.rows, r.options)).toBe(src)
  })
})

describe('abbrIssue', () => {
  const rows: CharacterRow[] = [
    { name: '大虎', color: '', abbr: 'DH' },
    { name: '东海', color: '', abbr: '' },
    { name: '林', color: '', abbr: '' },
  ]

  it('没写简称 → 无问题', () => {
    expect(abbrIssue('', rows, 1)).toBeNull()
  })

  it('简称与某个角色的全名相同 → 警告（全名优先，简称不生效）', () => {
    expect(abbrIssue('林', rows, 1)?.level).toBe('warning')
    expect(abbrIssue('林', rows, 1)?.message).toMatch(/全名优先/)
  })

  it('简称与靠前一行的重复 → 警告（靠前的生效）', () => {
    const issue = abbrIssue('DH', rows, 1)
    expect(issue?.level).toBe('warning')
    expect(issue?.message).toMatch(/大虎/)
  })

  it('靠前那一行自己不报重复（重复的判定只朝前看）', () => {
    expect(abbrIssue('DH', rows, 0)).toBeNull()
  })

  it('简称撞内置富文本标签名 → 警告，成对标签说明「校验会报错」', () => {
    for (const a of ['b', 'i', 'u', 's']) expect(abbrIssue(a, rows, 1)?.message).toMatch(/没闭合.*校验直接报错/)
    for (const a of ['br', 'pause']) expect(abbrIssue(a, rows, 1)?.message).toMatch(/尖括号写法不生效/)
  })

  it('含禁用字符 → 警告（该简称不生效）', () => {
    expect(abbrIssue('a:b', rows, 1)?.level).toBe('warning')
  })

  it('前后空白不算数（与播放层同一条判据）——比较的两侧都要 trim', () => {
    expect(abbrIssue('   ', rows, 1)).toBeNull()
    // 「 DH」与「DH」在播放层是同一个串，GUI 里也必须判成重复——两个方向都要判到。
    expect(abbrIssue(' DH ', rows, 1)?.message).toMatch(/靠前的那个生效/)
    const padded: CharacterRow[] = [{ name: '大虎', color: '', abbr: ' DH ' }, { name: '东海', color: '', abbr: '' }]
    expect(abbrIssue('DH', padded, 1)?.message).toMatch(/靠前的那个生效/)
  })

  it('正常简称无问题', () => {
    expect(abbrIssue('DH2', rows, 1)).toBeNull()
  })
})

describe('formatRows', () => {
  it('写回保序、两空格缩进、空颜色写成空对象', () => {
    expect(formatRows([{ name: '甲', color: '', abbr: '' }, { name: '乙', color: '#7fb3d5', abbr: '' }]))
      .toBe('{\n  "甲": {},\n  "乙": {\n    "color": "#7fb3d5"\n  }\n}\n')
  })

  it('往返幂等', () => {
    const src = formatRows([{ name: '甲', color: '', abbr: '' }, { name: '乙', color: '#7fb3d5', abbr: '' }])
    const r = parseRows(src)
    expect(r.ok && formatRows(r.rows, r.options)).toBe(src)
  })

  it('空表写成空对象', () => {
    expect(formatRows([])).toBe('{}\n')
  })
})

describe('nameIssue', () => {
  const rows: CharacterRow[] = [{ name: '甲', color: '', abbr: '' }, { name: '乙', color: '', abbr: '' }]

  it('空名字是错误', () => {
    expect(nameIssue('', rows, 0)?.level).toBe('error')
    expect(nameIssue('   ', rows, 0)?.level).toBe('error')
  })

  it('含禁用字符是错误', () => {
    for (const n of ['a<b', 'a>b', 'a:b', 'a：b']) expect(nameIssue(n, rows, 0)?.level).toBe('error')
  })

  // 整数形态的 JSON 键会被 Object.entries / JSON.stringify 提到最前按数值排，
  // 「键顺序即声明顺序即配色槽位」这条不变量在它们身上失效。
  it('纯数字名是错误（会打乱键顺序）', () => {
    for (const n of ['7', '42', '0']) expect(nameIssue(n, rows, 0)?.level).toBe('error')
    expect(nameIssue('7号', rows, 0)).toBeNull()
    expect(nameIssue('机器人7', rows, 0)).toBeNull()
  })

  it('与别的角色重名是错误（不含自己）', () => {
    expect(nameIssue('乙', rows, 0)?.level).toBe('error')
    expect(nameIssue('甲', rows, 0)).toBeNull()
  })

  it('与内置自闭合标签同名 → 警告：尖括号写法不生效', () => {
    for (const n of ['br', 'pause']) {
      const issue = nameIssue(n, rows, 0)
      expect(issue?.level).toBe('warning')
      expect(issue?.message).toMatch(/尖括号写法不生效/)
    }
  })

  it('与内置成对标签同名 → 警告里说明「校验会报错」（未闭合标签，比不着色更严重）', () => {
    for (const n of ['b', 'i', 'u', 's']) {
      const issue = nameIssue(n, rows, 0)
      expect(issue?.level).toBe('warning')
      expect(issue?.message).toMatch(/没闭合.*校验直接报错/)
    }
  })

  it('错误优先于警告（叫 b 又重名 → 先报重名）', () => {
    const dup: CharacterRow[] = [{ name: 'b', color: '', abbr: '' }, { name: 'b', color: '', abbr: '' }]
    expect(nameIssue('b', dup, 0)?.level).toBe('error')
  })

  it('保留名 characters / options 是错误（扁平写法里会把整份文件判成两层形状）', () => {
    for (const n of ['characters', 'options']) {
      const issue = nameIssue(n, rows, 0)
      expect(issue?.level).toBe('error')
      expect(issue?.message).toMatch(/保留名/)
    }
  })

  it('正常名字无问题', () => {
    expect(nameIssue('丙', rows, 0)).toBeNull()
  })
})

describe('canCommit', () => {
  it('只拦重名——那是唯一会丢角色的写回', () => {
    expect(canCommit([{ name: '甲', color: '', abbr: '' }, { name: '乙', color: '', abbr: '' }])).toBe(true)
    expect(canCommit([{ name: '甲', color: '', abbr: '' }, { name: '甲', color: '', abbr: '' }])).toBe(false)
  })

  /**
   * 空名 / 禁用字符 / 纯数字这些同样不合法，但写回不丢任何东西（只是那个角色不生效），
   * 而它们往往是作者手写 JSON 时留下的。若因它们锁死整表，作者就再也改不动这个文件。
   */
  it('其余不合法的名字照常写回（否则坏文件永远修不好）', () => {
    expect(canCommit([{ name: '', color: '', abbr: '' }])).toBe(true)
    expect(canCommit([{ name: 'a:b', color: '', abbr: '' }])).toBe(true)
    expect(canCommit([{ name: '7', color: '', abbr: '' }])).toBe(true)
    expect(canCommit([{ name: 'b', color: '', abbr: '' }])).toBe(true)
  })
})
