import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from '@kiny/engine'
import { tokenizeLine, parseNodes, parseOutline, type OutlineItem } from './kin'

/** 取某 class 的全部 token 文本，便于断言「某语义被识别」而不绑死 token 序列。 */
const pick = (line: string, cls: string) =>
  tokenizeLine(line).filter((t) => t.cls === cls).map((t) => t.text)
const text = (line: string) => tokenizeLine(line).map((t) => t.text).join('')

describe('tokenizeLine —— 语义着色', () => {
  it('整行还原：token 拼回原文一字不差', () => {
    const samples = [
      '// 注释',
      '=== 码头开场 ===',
      '~ let imposter = random(0, 1)   // 开局随机',
      '* {!know_geo} [摊开地图] -> 出发前',
      '> > 「走水路。」',
      '雾里传来一声汽笛，{ shuffle("闷在水汽里", "辨不出") }。',
    ]
    for (const s of samples) expect(text(s)).toBe(s)
  })

  it('整行注释 → t-comment', () => {
    expect(pick('// 雾港之夜', 't-comment')).toContain('// 雾港之夜')
  })

  it('行尾注释与代码分离', () => {
    expect(pick('~ let x = 0   // 计数', 't-comment')).toEqual(['// 计数'])
    expect(pick('~ let x = 0   // 计数', 't-keyword')).toContain('let')
  })

  it('节点头 === name === → 名字是 t-node、分隔符 t-node-d', () => {
    expect(pick('=== 酒馆闲谈 ===', 't-node')).toEqual(['酒馆闲谈'])
    expect(pick('=== 酒馆闲谈 ===', 't-node-d')).toEqual(['===', '==='])
  })

  it('选项标记 * / + → t-marker，且选项内 [] 为 t-bracket', () => {
    expect(pick('* [收好东西] -> 入座', 't-marker')[0]).toMatch(/^\*/)
    expect(pick('* [收好东西] -> 入座', 't-bracket')).toEqual(['[收好东西]'])
    expect(pick('+ 粘性选项', 't-marker')[0]).toMatch(/^\+/)
  })

  it('逻辑行 ~ → t-logic 标记 + 关键字/数字着色', () => {
    expect(pick('~ let asked = 0', 't-logic')[0]).toMatch(/^~/)
    expect(pick('~ let asked = 0', 't-keyword')).toContain('let')
    expect(pick('~ let asked = 0', 't-num')).toContain('0')
  })

  it('命令行 @ → t-command；@bg_show 的字符串实参 t-string', () => {
    expect(pick('@bg_show("harbor_fog.jpg")', 't-command')).toContain('@bg_show')
    expect(pick('@bg_show("harbor_fog.jpg")', 't-string')).toEqual(['"harbor_fog.jpg"'])
  })

  it('跳转 -> 目标 → t-divert', () => {
    expect(pick('-> 出发前', 't-divert')[0]).toMatch(/->\s*出发前/)
    expect(pick('我看准了。\n'.trim() + ' -> 交付', 't-divert')[0]).toMatch(/->\s*交付/)
  })

  it('插值 { } → t-interp 包裹，内部函数名也着色', () => {
    const toks = tokenizeLine('{ once("看一眼。") }')
    expect(toks.some((t) => t.cls === 't-interp' && t.text === '{')).toBe(true)
    expect(toks.some((t) => t.cls === 't-interp' && t.text === '}')).toBe(true)
    expect(toks.some((t) => t.cls === 't-string' && t.text === '"看一眼。"')).toBe(true)
  })

  it('前导分支符 > → depth-guide', () => {
    expect(pick('> > 你借灯影摊开地图。', 'depth-guide')[0]).toMatch(/^>/)
  })

  it('空行 → 空 token 列表', () => {
    expect(tokenizeLine('')).toEqual([])
  })

  it('内联富文本标签 <b>…</b> → t-tag，包裹的文字仍是正文', () => {
    expect(pick('她说：<b>别回头</b>。', 't-tag')).toEqual(['<b>', '</b>'])
    expect(pick('她说：<b>别回头</b>。', 't-text')).toContain('别回头')
  })

  it('取值标签 <color=…> / <size=…> 连取值一起 t-tag', () => {
    expect(pick('<color=#c00>红</color>', 't-tag')).toEqual(['<color=#c00>', '</color>'])
    expect(pick('这个词<size=1.5>很大</size>。', 't-tag')).toEqual(['<size=1.5>', '</size>'])
  })

  it('自闭合 <br> → t-tag', () => {
    expect(pick('第一行<br>第二行', 't-tag')).toEqual(['<br>'])
  })

  it('其余标签可着色：斜体/下划线/删除线', () => {
    expect(pick('<i>斜</i><u>下</u><s>删</s>', 't-tag')).toEqual([
      '<i>', '</i>', '<u>', '</u>', '<s>', '</s>',
    ])
  })

  it('非标签的字面 < 不误判为 t-tag', () => {
    expect(pick('若 1 < 2 则成立', 't-tag')).toEqual([])
    expect(text('若 1 < 2 则成立')).toBe('若 1 < 2 则成立')
  })

  it('含标签行整行还原一字不差', () => {
    const s = '她说：<b>别回头</b>，<color=#c00>消失在<i>雾</i>里</color>。'
    expect(text(s)).toBe(s)
  })
})

describe('parseNodes —— 节点导航', () => {
  const SRC = [
    '~ let x = 0',
    '-> 开场',
    '',
    '=== 开场 ===',
    '正文。',
    '-> 出发前',
    '=== 出发前 ===',
    '* [走] -> 开场',
    '=== 末 ===',
    '-> END',
  ].join('\n')

  it('抽出全部节点名与 1-based 行号', () => {
    const ns = parseNodes(SRC)
    expect(ns.map((n) => n.name)).toEqual(['开场', '出发前', '末'])
    expect(ns.find((n) => n.name === '开场')!.line).toBe(4)
    expect(ns.find((n) => n.name === '出发前')!.line).toBe(7)
  })

  it('统计每个节点体内的出向跳转数（含 -> END）', () => {
    const ns = parseNodes(SRC)
    expect(ns.find((n) => n.name === '开场')!.diverts).toBe(1)
    expect(ns.find((n) => n.name === '出发前')!.diverts).toBe(1)
    expect(ns.find((n) => n.name === '末')!.diverts).toBe(1)
  })

  it('无节点 → 空数组', () => {
    expect(parseNodes('只有正文，没有节点。')).toEqual([])
  })
})

describe('parseNodes —— 名字与引擎同口径', () => {
  it('带参节点剥掉参数签名（引擎的 knot.name 里没有签名）', () => {
    const ns = parseNodes('=== 开场(n) ===\n-> END\n=== 商店(category, discount) ===\n-> END\n')
    expect(ns.map((n) => n.name)).toEqual(['开场', '商店'])
  })

  it('空参数列表也剥', () => {
    expect(parseNodes('=== 开场() ===\n').map((n) => n.name)).toEqual(['开场'])
  })

  it('名字里带括号但不构成参数列表的不剥（不以 ) 收尾）', () => {
    expect(parseNodes('=== 开场(未闭合 ===\n').map((n) => n.name)).toEqual(['开场(未闭合'])
  })

  it('节点头允许行首缩进（引擎是先 trim 再判的）', () => {
    expect(parseNodes('  === 开场 ===  \n').map((n) => n.name)).toEqual(['开场'])
  })

  it('子节点不进 parseNodes——它的消费方（补全的作用域判定、AI 的 readNode 切片）只认节点', () => {
    const ns = parseNodes('=== 开场 ===\n= 子一\n-> END\n=== 末 ===\n-> END\n')
    expect(ns.map((n) => n.name)).toEqual(['开场', '末'])
    // readNode 靠相邻两项的行号切节点体：子节点混进来会把节点体截断在第一个子节点处
    expect(ns.map((n) => n.line)).toEqual([1, 4])
  })
})

describe('parseOutline —— 大纲（节点 + 子节点）', () => {
  const SRC = [
    '=== 开场(n) ===',
    '正文。',
    '-> 子一',
    '= 子一',
    '-> 子二',
    '=子二',            // 引擎允许 = 后不带空格
    '-> END',
    '=== 末 ===',
    '-> END',
  ].join('\n')

  it('节点与子节点都列出，带 kind / parent / 行号', () => {
    expect(parseOutline(SRC)).toEqual<OutlineItem[]>([
      { name: '开场', kind: 'knot', parent: null, line: 1, diverts: 3 },
      { name: '子一', kind: 'stitch', parent: '开场', line: 4, diverts: 1 },
      { name: '子二', kind: 'stitch', parent: '开场', line: 6, diverts: 1 },
      { name: '末', kind: 'knot', parent: null, line: 8, diverts: 1 },
    ])
  })

  it('节点的跳转数含其子节点（这一行答的是「这个节点底下一共几处跳转」）', () => {
    const knot = parseOutline(SRC).find((n) => n.name === '开场')!
    expect(knot.diverts).toBe(3)
  })

  it('parseNodes 恰是 parseOutline 里的节点部分——两者不可能漂移', () => {
    expect(parseNodes(SRC)).toEqual(
      parseOutline(SRC).filter((n) => n.kind === 'knot').map(({ name, line, diverts }) => ({ name, line, diverts })),
    )
  })

  it('没有任何节点时子节点仍列出（宽容扫描，作者敲一半时大纲不该消失）', () => {
    expect(parseOutline('= 孤儿\n')).toEqual<OutlineItem[]>([
      { name: '孤儿', kind: 'stitch', parent: null, line: 1, diverts: 0 },
    ])
  })

  it('== 两个等号既不是节点也不是子节点（引擎会当场报错）', () => {
    expect(parseOutline('== 不是 ==\n')).toEqual([])
  })
})

describe('parseOutline —— 与引擎取名一致（属性测试）', () => {
  /**
   * 大纲的名字必须与引擎 AST 里的名字逐字相同，否则「按大纲上的名字去 AST 里查」的
   * 功能一律落空。这条断言把两边钉在一起：任一侧改了取名口径都会当场红。
   */
  const CASES: string[] = [
    // 真实作品，只覆盖最平凡的情形（11 个普通节点、0 子节点、0 带参节点）——
    // 它验的是「真实排版下不出岔子」，带参与子节点的判别力全靠下面这组手写用例。
    // vitest 的 cwd 恒为 editor/（package 根），故按仓库布局取同级 samples/。
    readFileSync(resolve(process.cwd(), '../samples/雾港之夜/main.kin'), 'utf8'),
    '=== 开场(n) ===\n-> END\n',
    '=== 商店(category, discount) ===\n-> END\n',
    '=== 开场() ===\n-> END\n',
    '  === 缩进 ===  \n-> END\n',
    '=== 父 ===\n-> 子\n= 子\n-> END\n=子二\n-> END\n',
    '=== 名.带点 ===\n-> END\n',
    '=== 开场 ===\n-> END\n',
    // 带参 + 子节点同时出现，且子节点写法两种都用上
    '=== 商店(cat, off) ===\n-> 货架\n= 货架\n-> 柜台\n=柜台\n-> END\n=== 街道 ===\n-> END\n',
    // 首个节点之前有开场白（preamble），节点头前后带多余空白
    '~ let x = 0\n正文。\n-> 开场\n   === 开场(n) ===   \n-> END\n',
    // 子节点名里带括号但不构成签名（引擎不对子节点做签名解析，整段都是名字）
    '=== 父 ===\n-> 子(x)\n= 子(x)\n-> END\n',
  ]

  it.each(CASES.map((src, i) => [i, src] as const))('第 %i 份源码的名字序列两侧一致', (_i, src) => {
    const file = parse(src, 'main.kin')
    const fromEngine = file.knots.flatMap((k) => [
      { name: k.name, kind: 'knot' as const },
      ...k.stitches.map((s) => ({ name: s.name, kind: 'stitch' as const })),
    ])
    const fromOutline = parseOutline(src).map(({ name, kind }) => ({ name, kind }))
    expect(fromOutline).toEqual(fromEngine)
  })
})
