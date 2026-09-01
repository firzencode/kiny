import { describe, it, expect } from 'vitest'
import { parse } from '../parser'
import { collectFragments } from './fragments'

const frags = (src: string) => collectFragments(parse(src, 'f.kin'))

describe('collectFragments', () => {
  // 模板插值照常归宿主 knot（模板在该 knot 内求值确实看得见它的局部），额外带 panelTemplate 标记
  // 供 checkVariables 就「模板长驻、跨节点重估」另发 warning。
  it('@panel 模板字面量里的插值被展开成带标记的 expr 片段（归宿主 knot）', () => {
    const fs = frags('=== A ===\n@panel("left", "HP: {hp}/{max}")\n-> END')
    const hp = fs.find((f) => f.code === 'hp')
    expect(hp).toBeDefined()
    expect(hp!.mode).toBe('expr')
    expect(hp!.scope).toEqual({ kind: 'knot', name: 'A' })
    expect(hp!.line).toBe(2)
    expect(hp!.panelTemplate).toBe(true)
    expect(fs.map((f) => f.code)).toContain('max')
  })
  it('正文插值不带 panelTemplate 标记', () => {
    const f = frags('=== A ===\n你有{gold}金币\n-> END').find((x) => x.code === 'gold')!
    expect(f.panelTemplate).toBeUndefined()
  })
  it('@panel 模板的转义被还原后再扫（与运行期 evalArg 同构）', () => {
    const codes = frags('=== A ===\n@panel("left", "HP: {hp}\\nSAN: {san}")\n-> END').map((f) => f.code)
    expect(codes).toContain('hp')
    expect(codes).toContain('san')
  })
  it('@panel 模板是表达式时不展开（静态展不开，属正确边界）', () => {
    // 候选串本身含 `{hp}`，整体却是 BinaryExpression——不认字面量就会把 hp 扫出来。
    const codes = frags('=== A ===\n@panel("left", "{hp}" + tpl)\n-> END').map((f) => f.code)
    expect(codes).toContain('"{hp}" + tpl')
    expect(codes).not.toContain('hp')
  })
  it('@panel 模板里未闭合的 { 不使收集崩溃（形态错误由 checkCommands 报）', () => {
    expect(() => frags('=== A ===\n@panel("left", "HP: {hp")\n-> END')).not.toThrow()
  })
  it('preamble 的 ~ 行是 global / stmt', () => {
    const fs = frags('~ let gold = 10\n=== A ===\n-> END')
    const g = fs.find((f) => f.code.includes('gold'))!
    expect(g.scope).toEqual({ kind: 'global' })
    expect(g.mode).toBe('stmt')
  })
  it('节点内插值是 knot / expr', () => {
    const fs = frags('=== A ===\n你有{gold}金币\n-> END')
    const f = fs.find((x) => x.code === 'gold')!
    expect(f.scope).toEqual({ kind: 'knot', name: 'A' })
    expect(f.mode).toBe('expr')
  })
  it('@if 条件、选项条件、divert/command 实参都被收', () => {
    const src = [
      '=== A ===',
      '@bg_show(currentBg)',
      '@if {met === 0}',
      '> 第一次。',
      '* {gold >= 5} [买] -> 店("酒", n)',
      '= 子',
      '-> END',
    ].join('\n')
    const codes = frags(src).map((f) => f.code)
    expect(codes).toContain('currentBg')   // command 实参
    expect(codes).toContain('met === 0')   // @if 条件
    expect(codes).toContain('gold >= 5')   // 选项条件
    expect(codes).toContain('"酒"')         // divert 实参 1
    expect(codes).toContain('n')           // divert 实参 2
  })
  it('选项体内的片段仍归宿主 knot', () => {
    const src = ['=== A ===', '* [选] ', '> ~ gold -= 5', '> -> END'].join('\n')
    const f = frags(src).find((x) => x.code.includes('gold -='))!
    expect(f.scope).toEqual({ kind: 'knot', name: 'A' })
    expect(f.mode).toBe('stmt')
  })
  it('~~~ 逻辑块是 stmt', () => {
    const fs = frags('=== A ===\n~~~\nlet t = 0\n~~~\n-> END')
    const f = fs.find((x) => x.code.includes('let t'))!
    expect(f.mode).toBe('stmt')
    expect(f.scope).toEqual({ kind: 'knot', name: 'A' })
  })
  it('子节点体内的片段归宿主 knot', () => {
    const fs = frags('=== A ===\n-> sub\n= sub\n你有{gold}金币\n-> END')
    const f = fs.find((x) => x.code === 'gold')!
    expect(f.scope).toEqual({ kind: 'knot', name: 'A' })
  })
})
