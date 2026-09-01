import { describe, it, expect, vi } from 'vitest'
import { parse } from '@kiny/engine'
import { countText, sumStats, emptyStats } from './countText'

// 默认走真 parse；个别用例用 mockReturnValueOnce 换成畸形 AST。
vi.mock('@kiny/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@kiny/engine')>()
  return { ...actual, parse: vi.fn(actual.parse) }
})

const words = (src: string) => countText(src, 'a.kin')?.words

describe('countText —— 正文字数', () => {
  it('只数读者读得到的正文', () => {
    expect(words('=== A ===\n你好世界\n-> END')).toBe(4)
  })

  it('章节头 / 子节点头不算', () => {
    expect(words('=== 第一章 ===\n甲乙\n= 子节点\n丙丁\n-> END')).toBe(4)
  })

  it('命令 / 逻辑行 / 逻辑块 / 跳转 / 注释都不算', () => {
    const src = [
      '~ let hp = 10',
      '=== A ===',
      '@bg_show("harbor.jpg")',
      '~ hp = hp - 1',
      '~~~',
      'function f() { return 1 }',
      '~~~',
      '// 这行是注释',
      '/* 这几行',
      '也是注释 */',
      '-> END',
    ].join('\n')
    expect(words(src)).toBe(0)
  })

  it('行尾注释不算，其前的正文照算', () => {
    expect(words('=== A ===\n你好世界 // 这里要改\n-> END')).toBe(4)
  })

  it('选项文本算，选项标记 / 标签 / 条件不算', () => {
    expect(words('=== A ===\n* [走开] -> END')).toBe(2)
    expect(words('=== A ===\n* 你好世界 -> END')).toBe(4)
    expect(words('~ let g = 1\n=== A ===\n* (等) {g > 0} [站着不动] -> END')).toBe(4)
  })

  it('选项行的 [] 内外三段都算', () => {
    expect(words('=== A ===\n* 前[中]后 -> END')).toBe(3)
  })

  it('嵌套正文（选项体 / 条件分支体）照算', () => {
    const src = ['=== A ===', '* [推门]', '> 你推开了那扇门。', '> -> END'].join('\n')
    expect(words(src)).toBe(2 + 8)
  })

  it('嵌套选项组也算', () => {
    const src = ['=== A ===', '* [外层]', '> 甲乙', '> * [内层]', '> > 丙丁戊', '> > -> END'].join('\n')
    expect(words(src)).toBe(2 + 2 + 2 + 3)
  })

  it('插值不算，插值两侧的文字照算', () => {
    expect(words('~ let n = 1\n=== A ===\n你有{n}金币\n-> END')).toBe(4)
  })

  it('富文本标签不算，标签里的文字照算', () => {
    expect(words('=== A ===\n<color=#ff0000>他喊了一声</color>\n-> END')).toBe(5)
    expect(words('=== A ===\n第一句<br>第二句\n-> END')).toBe(6)
  })

  it('不计空白（中文习惯）', () => {
    expect(words('=== A ===\n你 好\t世 界\n-> END')).toBe(4)
    expect(words('=== A ===\n甲　乙\n-> END')).toBe(2) // 全角空格
  })

  it('零宽字符不算字（从网页粘贴常带进来）', () => {
    // 一律写转义：直接嵌字面不可见字符的话，哪天被编辑器 / 格式化工具清掉，
    // 这行就变成 words('甲乙丙丁戊') === 5、照样绿，而 diff 里完全看不出来。
    // 四个码点各钉一遍，免得实现被窄化成只认其中一两个。
    const zw = '\u200B\u200C\u200D\uFEFF'
    expect(words(`=== A ===\n甲${zw[0]}乙${zw[1]}丙${zw[2]}丁${zw[3]}戊\n-> END`)).toBe(5)
  })

  it('节点参数名不算正文', () => {
    expect(words('=== 店(cat, n) ===\n甲乙\n-> END')).toBe(2)
  })

  it('开场（首个节点之前）的正文也算', () => {
    expect(words('开场白四字\n-> A\n\n=== A ===\n-> END')).toBe(5)
  })
})

describe('countText —— 解析不了就返回 null', () => {
  it('插值敲到一半：返回 null，不猜', () => {
    expect(countText('=== A ===\n你好{未闭合\n-> END', 'a.kin')).toBeNull()
  })

  it('`~~~` 块刚开头：返回 null', () => {
    expect(countText('=== A ===\n正文\n~~~\nconst x = 1', 'a.kin')).toBeNull()
  })

  it('块注释没闭合：返回 null', () => {
    expect(countText('=== A ===\n正文\n/* 刚敲下的', 'a.kin')).toBeNull()
  })

  it('空文件解析得了，各项为零', () => {
    expect(countText('', 'a.kin')).toEqual(emptyStats())
  })

  // 遍历本身抛错（将来 AST 加变体、字段改名）也要落到 null，不能往外抛：
  // 异常会逐层逃出调用方的循环与 setTimeout，那一轮**整个项目**的统计都写不进去，
  // 状态栏于是一直挂着上次的旧数字越写越错。坏文件只该把自己变成 null。
  it('遍历自身抛错时返回 null，而不是把异常抛给调用方', () => {
    vi.mocked(parse).mockReturnValueOnce({
      path: 'a.kin',
      preamble: [{ kind: 'choiceGroup' }], // 缺 choices，遍历时必 TypeError
      knots: [],
      richTextIssues: [],
    } as never)
    expect(() => countText('随便什么', 'a.kin')).not.toThrow()
    vi.mocked(parse).mockReturnValueOnce({
      path: 'a.kin',
      preamble: [{ kind: 'choiceGroup' }],
      knots: [],
      richTextIssues: [],
    } as never)
    expect(countText('随便什么', 'a.kin')).toBeNull()
  })
})

describe('countText —— 结构概览', () => {
  it('数出节点 / 子节点 / 选项 / 命令 / 跳转 / 行数', () => {
    const src = [
      '=== A ===',
      '@bg_show("x.jpg")',
      '开场白。',
      '* [选项一] -> B',
      '* [选项二]',
      '> 二。',
      '> -> B',
      '= 子节点',
      '子节点正文。',
      '-> END',
      '=== B ===',
      '-> END',
    ].join('\n')
    const s = countText(src, 'a.kin')!
    expect(s.knots).toBe(2)
    expect(s.stitches).toBe(1)
    expect(s.choices).toBe(2)
    expect(s.commands).toBe(1)
    expect(s.diverts).toBe(4)
    expect(s.lines).toBe(12)
  })

  it('行数不把结尾换行多算一行', () => {
    expect(countText('甲\n-> END\n', 'a.kin')!.lines).toBe(2)
    expect(countText('甲\n-> END', 'a.kin')!.lines).toBe(2)
  })
})

describe('sumStats', () => {
  it('空集合是零', () => {
    expect(sumStats([])).toEqual(emptyStats())
  })

  it('逐项相加', () => {
    const a = countText('=== A ===\n甲\n-> END', 'a.kin')!
    const b = countText('=== B ===\n乙丙\n-> END', 'b.kin')!
    const t = sumStats([a, b])
    expect(t.words).toBe(3)
    expect(t.knots).toBe(2)
    expect(t.diverts).toBe(2)
  })
})
