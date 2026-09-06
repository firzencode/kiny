import { describe, it, expect } from 'vitest'
import { parse } from '../parser'
import { KIN_SPEC_SECTION_14 } from '../_test-helpers/spec-example'
import { analyze } from './index'

describe('analyze 集成 —— 雾港之夜', () => {
  it('真实 §14 完整示例零 diagnostics', () => {
    const r = analyze([parse(KIN_SPEC_SECTION_14, 'main.kin')])
    expect(r.diagnostics).toEqual([])
    expect(r.program).not.toBeNull()
  })
})

describe('analyze 集成 —— 多文件', () => {
  it('跨文件节点重名 + 全局变量重复各报一次', () => {
    const a = '~ let gold = 1\n=== 开场 ===\n-> END'
    const b = '~ let gold = 2\n=== 开场 ===\n-> END'
    const r = analyze([parse(a, 'a.kin'), parse(b, 'b.kin')])
    const codes = r.diagnostics.map((d) => d.code)
    expect(codes).toContain('duplicate-knot')
    expect(codes).toContain('duplicate-global')
    expect(r.program).toBeNull()
  })
})
