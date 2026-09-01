import { describe, it, expect } from 'vitest'
import { searchProject, applyReplace, wholeWordApplicable, groupMatchesByFile, type Match, type SearchOptions } from './projectSearch'

const OPTS: SearchOptions = { caseSensitive: false, wholeWord: false, regex: false }
const opts = (o: Partial<SearchOptions> = {}): SearchOptions => ({ ...OPTS, ...o })

const files = (m: Record<string, string>) => Object.entries(m).map(([path, source]) => ({ path, source }))

describe('searchProject —— 字面搜索', () => {
  it('跨文件跨行命中，行号与列号正确', () => {
    const r = searchProject(
      files({ 'a.kin': '第一行\n提到码头\n', 'b.kin': '码头在这里\n' }),
      '码头',
      opts(),
    )
    expect(r.error).toBeNull()
    expect(r.matches).toEqual<Match[]>([
      { path: 'a.kin', line: 2, col: 2, length: 2, text: '提到码头' },
      { path: 'b.kin', line: 1, col: 0, length: 2, text: '码头在这里' },
    ])
  })

  it('同一行多处各自成条', () => {
    const r = searchProject(files({ 'a.kin': 'abab' }), 'ab', opts())
    expect(r.matches.map((m) => m.col)).toEqual([0, 2])
  })

  it('空搜索词不返回任何命中，也不报错', () => {
    const r = searchProject(files({ 'a.kin': '任意内容' }), '', opts())
    expect(r).toEqual({ matches: [], error: null, truncated: null })
  })

  it('字面模式下正则元字符按字面理解', () => {
    const r = searchProject(files({ 'a.kin': 'a.c\nabc' }), 'a.c', opts())
    expect(r.matches.map((m) => m.line)).toEqual([1])
  })
})

describe('searchProject —— 大小写开关', () => {
  it('默认不敏感', () => {
    const r = searchProject(files({ 'a.kin': 'Harbor\nharbor' }), 'harbor', opts())
    expect(r.matches).toHaveLength(2)
  })

  it('开启后只命中同样大小写的', () => {
    const r = searchProject(files({ 'a.kin': 'Harbor\nharbor' }), 'harbor', opts({ caseSensitive: true }))
    expect(r.matches.map((m) => m.line)).toEqual([2])
  })
})

describe('searchProject —— 正则开关', () => {
  it('开启后模式生效', () => {
    const r = searchProject(files({ 'a.kin': '第 1 章\n第 22 章\n第三章' }), '第 \\d+ 章', opts({ regex: true }))
    expect(r.matches.map((m) => m.line)).toEqual([1, 2])
  })

  it('非法模式返回人话错误而不抛异常，且不返回命中', () => {
    const r = searchProject(files({ 'a.kin': 'abc' }), '(', opts({ regex: true }))
    expect(r.error).toBeTruthy()
    expect(r.matches).toEqual([])
  })

  it('零宽匹配不死循环', () => {
    // `x*` 在每个位置都能匹配空串；不手动推进 lastIndex 就会挂死在第 0 位。
    const r = searchProject(files({ 'a.kin': 'abc' }), 'x*', opts({ regex: true }))
    expect(r.matches.length).toBeGreaterThan(0)
    expect(r.matches.length).toBeLessThanOrEqual(4)
    expect(r.matches.every((m) => m.length === 0)).toBe(true)
  })

  it('前瞻断言这类零宽模式同样不死循环', () => {
    const r = searchProject(files({ 'a.kin': 'aaa' }), '(?=a)', opts({ regex: true }))
    expect(r.matches).toHaveLength(3)
  })
})

describe('wholeWordApplicable —— 全词开关只在有意义时可用', () => {
  it('ASCII 词可用', () => {
    expect(wholeWordApplicable('harbor', false)).toBe(true)
    expect(wholeWordApplicable('foo bar', false)).toBe(true)
  })

  it('中文词不可用——JS 的 \\b 只认 [A-Za-z0-9_]，包上去等于反向失效', () => {
    expect(wholeWordApplicable('码头', false)).toBe(false)
    expect(wholeWordApplicable('去码头', false)).toBe(false)
  })

  it('首尾任一不是词字符就不可用', () => {
    expect(wholeWordApplicable('-> a', false)).toBe(false)
    expect(wholeWordApplicable('a.', false)).toBe(false)
  })

  it('正则模式下一律不可用（作者可直接写 \\b）', () => {
    expect(wholeWordApplicable('harbor', true)).toBe(false)
  })

  it('空串不可用', () => {
    expect(wholeWordApplicable('', false)).toBe(false)
  })
})

describe('searchProject —— 全词', () => {
  it('开启后只命中独立的词', () => {
    const r = searchProject(files({ 'a.kin': 'harbor\nharborside\nthe harbor.' }), 'harbor', opts({ wholeWord: true }))
    expect(r.matches.map((m) => m.line)).toEqual([1, 3])
  })

  it('不适用时静默忽略该开关，而不是搜不到东西', () => {
    const r = searchProject(files({ 'a.kin': '去码头看看' }), '码头', opts({ wholeWord: true }))
    expect(r.matches).toHaveLength(1)
  })
})

describe('searchProject —— 上限与预算', () => {
  it('命中数到顶即停并如实标注', () => {
    const r = searchProject(files({ 'a.kin': 'aaaaa' }), 'a', opts(), { maxMatches: 3 })
    expect(r.matches).toHaveLength(3)
    expect(r.truncated).toBe('limit')
  })

  it('未到顶时 truncated 为 null', () => {
    const r = searchProject(files({ 'a.kin': 'aaaaa' }), 'a', opts(), { maxMatches: 99 })
    expect(r.truncated).toBeNull()
  })

  it('超时预算即中止并如实标注', () => {
    let t = 0
    const now = () => (t += 100) // 每次读表前进 100ms
    const r = searchProject(files({ 'a.kin': 'a\nb\nc\nd\ne\nf' }), 'a', opts(), { timeBudgetMs: 250, now })
    expect(r.truncated).toBe('time')
  })
})

describe('applyReplace —— 按字面文本、从后往前', () => {
  const find = (source: string, q: string) => searchProject([{ path: 'a.kin', source }], q, opts()).matches

  it('替换文本里的 $& / $1 按字面插入，不当占位符展开', () => {
    const src = '价格 X 元'
    expect(applyReplace(src, find(src, 'X'), '$&')).toBe('价格 $& 元')
    expect(applyReplace(src, find(src, 'X'), '$1')).toBe('价格 $1 元')
    expect(applyReplace(src, find(src, 'X'), '$$')).toBe('价格 $$ 元')
  })

  it('同一行多处、且替换文本长度不同，结果仍正确', () => {
    const src = 'a-a-a'
    expect(applyReplace(src, find(src, 'a'), 'XYZ')).toBe('XYZ-XYZ-XYZ')
    expect(applyReplace(src, find(src, 'a'), '')).toBe('--')
  })

  it('跨行替换互不干扰', () => {
    const src = '一 a 二\n三 a 四'
    expect(applyReplace(src, find(src, 'a'), '甲乙丙')).toBe('一 甲乙丙 二\n三 甲乙丙 四')
  })

  it('只替换传入的那几处，别的同名文字不动', () => {
    const src = 'a 行一\na 行二'
    const only = find(src, 'a').filter((m) => m.line === 2)
    expect(applyReplace(src, only, 'Z')).toBe('a 行一\nZ 行二')
  })

  it('零处改动时原样返回（含结尾换行）', () => {
    expect(applyReplace('甲\n乙\n', [], 'Z')).toBe('甲\n乙\n')
  })

  it('保留 CRLF 之外的原始行结构：结尾无换行时不平白加一个', () => {
    const src = 'a'
    expect(applyReplace(src, find(src, 'a'), 'b')).toBe('b')
  })

  it('零宽匹配的替换等于纯插入', () => {
    const src = 'ab'
    const m = searchProject([{ path: 'a.kin', source: src }], '(?=b)', opts({ regex: true })).matches
    expect(applyReplace(src, m, '-')).toBe('a-b')
  })
})

describe('groupMatchesByFile', () => {
  it('按文件分组且保持首次出现的文件顺序', () => {
    const r = searchProject(files({ 'b.kin': 'a\na', 'a.kin': 'a' }), 'a', opts())
    const g = groupMatchesByFile(r.matches)
    expect(g.map((x) => x.path)).toEqual(['b.kin', 'a.kin'])
    expect(g[0]!.items.map((m) => m.line)).toEqual([1, 2])
  })

  it('空命中给空数组', () => {
    expect(groupMatchesByFile([])).toEqual([])
  })
})

describe('applyReplace —— 写前校验', () => {
  it('该行已不是搜到它时的样子 → 整行跳过，绝不拿过期的列去切正文', () => {
    const src = '你站在码头边。'
    const ms = searchProject([{ path: 'a.kin', source: src }], '码头', opts()).matches
    // 命中记录还是旧的，缓冲已经被改过（比如上一次替换、或作者又敲了字）
    const changed = '你现在站在码头边。'
    expect(applyReplace(changed, ms, '旧港')).toBe(changed)
  })

  it('同一批里只跳过对不上的那一行，别的照改', () => {
    const src = '甲 x 乙\n丙 x 丁'
    const ms = searchProject([{ path: 'a.kin', source: src }], 'x', opts()).matches
    const changed = '甲甲 x 乙\n丙 x 丁' // 第 1 行变了，第 2 行没变
    expect(applyReplace(changed, ms, 'Z')).toBe('甲甲 x 乙\n丙 Z 丁')
  })
})

describe('searchProject —— 正则标志的取舍', () => {
  it('星平面字符不会被切成半个代理对', () => {
    const r = searchProject(files({ 'a.kin': '海豚🐬在这儿' }), '.', opts({ regex: true }))
    expect(r.matches.every((m) => m.length === 1 || m.length === 2)).toBe(true)
    const dolphin = r.matches.find((m) => m.text.slice(m.col, m.col + m.length) === '🐬')
    expect(dolphin).toBeDefined()
  })

  it('`u` 标志下非法、但普通模式合法的写法照样能用（退回不带 u）', () => {
    const r = searchProject(files({ 'a.kin': 'a-b' }), 'a\\-b', opts({ regex: true }))
    expect(r.error).toBeNull()
    expect(r.matches).toHaveLength(1)
  })

  it('两种标志都编译不过才算模式有错', () => {
    const r = searchProject(files({ 'a.kin': 'abc' }), '(', opts({ regex: true }))
    expect(r.error).toBeTruthy()
  })
})
