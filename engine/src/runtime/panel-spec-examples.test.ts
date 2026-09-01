import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { storyFromEntry } from './_test-helpers'
import { analyze } from '../analyze'
import { parse } from '../parser'
import { plainText } from './spans'
import type { OutputEvent } from './types'

/**
 * 语言规范 §11 `@panel` 一节给出的示例——多行模板配方、模板快照语义的两条正确写法、
 * 以及绕开状态检查节点的反例。规范承诺这些片段可直接运行，本文件把该承诺钉成断言。
 *
 * fixture **直接从规范文件里抽取**，不在此内联复制：手抄的副本会与规范各自漂走，而漂走的方向
 * 恰恰是「副本恰好绕过了规范里的问题」——那样这套测试只能证明副本可运行，不能证明规范可运行。
 *
 * 同理，跑法一律走 `storyFromEntry`（真实入口解析），不用「从第一个 knot 起跑」的捷径：
 * 作者拿到的就是整个文件，preamble 触底而不跳转的示例在捷径下照常出面板、在真实入口下什么都不出。
 */

const SPEC_MD = readFileSync(fileURLToPath(new URL('../../../docs/reference/kin_spec_draft.md', import.meta.url)), 'utf8')

/**
 * 取规范里唯一含 marker 的代码块原文。命中数 ≠ 1 就抛——规范改了这里立刻红。
 * 只认顶格围栏；列表项内的缩进围栏被有意跳过（marker 一律取代码块内的标识符 / 节点名，
 * 不取散文注释——改动这些等于改示例本身，此时抛错正是想要的）。
 */
function specBlock(marker: string): string {
  const hits = [...SPEC_MD.matchAll(/^```[a-z]*\n([\s\S]*?)^```$/gm)].map((m) => m[1]!).filter((b) => b.includes(marker))
  if (hits.length !== 1) throw new Error(`规范里含「${marker}」的代码块有 ${hits.length} 个，期望恰好 1 个`)
  return hits[0]!.replace(/\n$/, '')
}

/** 示例必须自身干净：零 error，且零 fallthrough——「触底无出口」正是「跑起来什么都没有」的信号。 */
function specDiagnostics(src: string): string[] {
  return analyze([parse(src, 'main.kin')]).diagnostics.map((d) => `${d.severity}:${d.code} ${d.message}`)
}

/** 跑到不能推进，按序收集 panel 事件（槽位 + 纯文本）。 */
function panels(s: ReturnType<typeof storyFromEntry>): { slot: string; text: string }[] {
  const out: { slot: string; text: string }[] = []
  while (s.canContinue) {
    const e: OutputEvent = s.continue()
    if (e.kind === 'panel') out.push({ slot: e.slot, text: plainText(e.spans) })
  }
  return out
}

/** 跑到停下 → 依次选 → 继续跑，返回全过程的 panel 事件。 */
function panelsAfterChoices(s: ReturnType<typeof storyFromEntry>, picks: number[]): { slot: string; text: string }[] {
  const out = panels(s)
  for (const p of picks) {
    s.choose(p)
    out.push(...panels(s))
  }
  return out
}

describe('规范 §11 面板示例 —— 多行模板', () => {
  const SPEC = specBlock('status_panel')
  // 驱动：把收尾的 -> END 换成一个改变量的选项，用来验证「仍是活模板」。
  const DRIVEN = SPEC.replace('-> END', ['* [花掉 5 金币]', '> ~ gold -= 5', '> 你付了钱。', '> -> END'].join('\n'))

  it('规范原文自身干净：零诊断（含 fallthrough——触底无出口等于跑起来什么都没有）', () => {
    expect(specDiagnostics(SPEC)).toEqual([])
  })

  it('从真实入口跑得出面板：反引号里的字面换行等价于 <br>，一个 <br> 都不用写', () => {
    // plainText 把 break 段渲染成 \n，故三行文本在这里就是两个换行。
    expect(panels(storyFromEntry(SPEC))[0]).toEqual({ slot: 'left', text: '状态\nHP: 80 / 100\n金币: 12' })
  })

  it('仍是活模板：{插值} 每个事件边界重估', () => {
    expect(panelsAfterChoices(storyFromEntry(DRIVEN), [0]).map((p) => p.text)).toEqual([
      '状态\nHP: 80 / 100\n金币: 12',
      '状态\nHP: 80 / 100\n金币: 7', // 选项里 gold -= 5 → 面板跟着变，无需重新 @panel
    ])
  })

  // 上一条钉不住「函数只调一次」——「每步重调函数」的实现同样会让面板跟着变。把值改成由 JS 在
  // 函数内直读（不经 `{}`），活性就只能来自重复调用：真只调一次的话，面板必须冻结在登记时的值。
  it('函数只在登记那一刻调用一次：绕过 {} 直读的值不会再变', () => {
    const frozen = DRIVEN.replace('金币: {gold}`', '金币: ` + gold')
    expect(panelsAfterChoices(storyFromEntry(frozen), [0]).map((p) => p.text)).toEqual([
      '状态\nHP: 80 / 100\n金币: 12', // gold -= 5 之后没有第二次 panel 事件
    ])
  })

  it('中文函数名不可用（§7 标识符须 ASCII）——故规范示例用 status_panel', () => {
    const cn = SPEC.replace(/status_panel/g, '状态栏')
    expect(specDiagnostics(cn).join()).toContain('non-ascii-identifier')
  })
})

describe('规范 §11 面板示例 —— 模板是快照', () => {
  // (a) 规范只印了 @panel 那一行，补成可跑的最小故事。
  const INSIDE_LINE = specBlock("at_home ? '在家'")
  const INSIDE = [
    '~ let at_home = true',
    '~ let hp = 10',
    '-> 港口',
    '',
    '=== 港口 ===',
    INSIDE_LINE,
    '出发前。',
    '* [出门]',
    '> ~ at_home = false',
    '> 你走出家门。',
    '> -> END',
  ].join('\n')

  it('(a) 规范那行插值语法有效，且条件在模板内部时改变量即换文案', () => {
    expect(specDiagnostics(INSIDE)).toEqual([])
    expect(panelsAfterChoices(storyFromEntry(INSIDE), [0]).map((p) => p.text)).toEqual(['在家｜HP 10', '外出｜HP 10'])
  })

  // (b) @if 包多条 @panel，所有分支汇流回状态检查节点。
  const ROUTED = specBlock('=== 状态检查 ===')

  it('(b) 规范原文自身干净：零诊断', () => {
    expect(specDiagnostics(ROUTED)).toEqual([])
  })

  it('(b) 所有分支汇流回状态检查节点：面板在两条模板间正常来回切', () => {
    expect(panelsAfterChoices(storyFromEntry(ROUTED), [0, 1]).map((p) => p.text)).toEqual([
      '在家｜HP 10',
      '外出｜HP 10｜体力 5',
      '在家｜HP 10',
    ])
  })

  it('(b) 粘性选项 + 是循环结构的前提：换成一次性 * 则第二回合选项已耗尽', () => {
    const once = ROUTED.replace(/^\+ /gm, '* ')
    const s = storyFromEntry(once)
    panels(s)
    s.choose(0)
    panels(s)
    expect(s.currentChoices).toHaveLength(1) // 只剩「回家」，回不到「出门」
  })

  // 反例：分支直接跳目标节点，绕开了 @if 所在的状态检查节点。
  // 规范的反例块只印了「主循环 / 探索」两节，接在同一个状态检查节点后面才完整。
  const BYPASS_TAIL = specBlock('=== 探索 ===')
  const BYPASS = [ROUTED.split('\n=== 主循环 ===')[0]!.replace(/\n+$/, ''), '', BYPASS_TAIL].join('\n')

  // 零诊断本身就是「这个坑静态查不出」的证据：语法全对，错的是路由结构。
  it('反例（按规范所述替换上例的主循环）零诊断——坑在语义不在语法，静态查不出', () => {
    expect(specDiagnostics(BYPASS)).toEqual([])
  })

  it('反例：绕开状态检查节点 → at_home 已改，面板却停在旧模板', () => {
    // 只有进状态检查那一次登记；改了 at_home 也不会重选模板——面板一直是「在家」。
    expect(panelsAfterChoices(storyFromEntry(BYPASS), [0]).map((p) => p.text)).toEqual(['在家｜HP 10'])
  })
})
