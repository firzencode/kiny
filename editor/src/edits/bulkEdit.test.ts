import { describe, it, expect } from 'vitest'
import { makeBulkEdit, planUndo } from './bulkEdit'

describe('makeBulkEdit', () => {
  it('只收真被改动的文件', () => {
    const edit = makeBulkEdit('替换 1 处', { 'a.kin': '甲', 'b.kin': '乙' }, { 'a.kin': '丙', 'b.kin': '乙' })
    expect(edit).not.toBeNull()
    expect(Object.keys(edit!.before)).toEqual(['a.kin'])
    expect(edit!.before).toEqual({ 'a.kin': '甲' })
    expect(edit!.after).toEqual({ 'a.kin': '丙' })
  })

  it('一处都没改时返回 null（不留一条空的可撤销记录）', () => {
    expect(makeBulkEdit('无', { 'a.kin': '甲' }, { 'a.kin': '甲' })).toBeNull()
    expect(makeBulkEdit('无', { 'a.kin': '甲' }, {})).toBeNull()
  })

  it('忽略当前缓冲里不存在的路径（文件在这期间被删了）', () => {
    const edit = makeBulkEdit('替换', { 'a.kin': '甲' }, { 'a.kin': '丙', '没了.kin': '丁' })
    expect(Object.keys(edit!.after)).toEqual(['a.kin'])
  })

  it('label 原样带上', () => {
    expect(makeBulkEdit('已替换 3 处（2 个文件）', { a: '1' }, { a: '2' })!.label).toBe('已替换 3 处（2 个文件）')
  })
})

describe('planUndo', () => {
  const edit = makeBulkEdit('替换', { 'a.kin': '旧A', 'b.kin': '旧B' }, { 'a.kin': '新A', 'b.kin': '新B' })!

  it('缓冲未被动过 → 全部还原', () => {
    expect(planUndo(edit, { 'a.kin': '新A', 'b.kin': '新B' })).toEqual({
      restore: { 'a.kin': '旧A', 'b.kin': '旧B' },
      skipped: [],
    })
  })

  it('某文件在替换之后被作者手改 → 跳过它，不吃掉新写的东西', () => {
    const r = planUndo(edit, { 'a.kin': '新A，后来又写了一段', 'b.kin': '新B' })
    expect(r.restore).toEqual({ 'b.kin': '旧B' })
    expect(r.skipped).toEqual(['a.kin'])
  })

  it('文件已不在缓冲里 → 同样跳过', () => {
    const r = planUndo(edit, { 'b.kin': '新B' })
    expect(r.restore).toEqual({ 'b.kin': '旧B' })
    expect(r.skipped).toEqual(['a.kin'])
  })

  it('全被改过 → 一处不还原', () => {
    const r = planUndo(edit, { 'a.kin': 'X', 'b.kin': 'Y' })
    expect(r.restore).toEqual({})
    expect(r.skipped).toEqual(['a.kin', 'b.kin'])
  })

  it('内容碰巧改回了 after 的样子也算没动过——只能按内容判，且还原到 before 无损', () => {
    const r = planUndo(edit, { 'a.kin': '新A', 'b.kin': '新B' })
    expect(r.skipped).toEqual([])
  })
})
