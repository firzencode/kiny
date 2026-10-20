import { describe, it, expect } from 'vitest'
import { parse, analyze } from '@kiny/engine'
import type { ProjectFile } from '@kiny/engine'
import { buildGraph } from './buildGraph'
import { layout, withNodePositions } from './layout'

function graphOf(sources: Record<string, string>, entry?: string) {
  const files: ProjectFile[] = Object.entries(sources).map(([path, src]) => parse(src, path))
  const { program } = analyze(files)
  return buildGraph(program, entry ?? null)
}

describe('layout', () => {
  it('空图 → 空布局', () => {
    const l = layout({ nodes: [], edges: [] })
    expect(l.nodes).toEqual([])
    expect(l.edges).toEqual([])
    expect(l.width).toBe(0)
  })

  it('线性 甲→乙→丙 逐层递增', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '-> 乙', '=== 乙 ===', '-> 丙', '=== 丙 ===', '-> END'].join('\n'),
    })
    const l = layout(g)
    const layerOf = (id: string) => l.nodes.find((n) => n.id === id)!.layer
    // preamble `-> 甲` 会合成开场 knot（layer 0）→ 甲/乙/丙 顺次递增
    expect(layerOf('乙')).toBe(layerOf('甲') + 1)
    expect(layerOf('丙')).toBe(layerOf('乙') + 1)
    // END 在最后一层
    expect(layerOf('END')).toBeGreaterThan(layerOf('丙'))
    // x 坐标随层递增
    expect(l.nodes.find((n) => n.id === '乙')!.x).toBeGreaterThan(l.nodes.find((n) => n.id === '甲')!.x)
  })

  it('有环 甲→乙→甲：仍能分层，回边被标记', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '-> 乙', '=== 乙 ===', '-> 甲'].join('\n'),
    })
    const l = layout(g)
    // 两节点都在图里
    expect(l.nodes.find((n) => n.id === '甲')).toBeTruthy()
    expect(l.nodes.find((n) => n.id === '乙')).toBeTruthy()
    // 恰有一条回边（乙→甲）
    const backs = l.edges.filter((e) => e.backEdge)
    expect(backs.length).toBeGreaterThanOrEqual(1)
    const b = backs.find((e) => e.from === '乙' && e.to === '甲')
    expect(b).toBeTruthy()
  })

  it('确定性：同图两次布局结果一致', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '* [a] -> 乙', '* [b] -> 丙', '=== 乙 ===', '-> END', '=== 丙 ===', '-> END'].join('\n'),
    })
    expect(layout(g)).toEqual(layout(g))
  })

  it('resolved 边有折线锚点，未解析边甩残桩', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '-> 乙', '=== 乙 ===', '-> END'].join('\n'),
    })
    const l = layout(g)
    const e = l.edges.find((x) => x.from === '甲' && x.to === '乙')!
    expect(e.points).toHaveLength(2)
    expect(e.points[0]!.x).toBeLessThan(e.points[1]!.x) // 从右锚甩向下一层左锚
  })

  it('stitch 目标边锚到子节点行高（非 knot 头）', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '-> 乙.子', '=== 乙 ===', '头部。', '= 头', '正文', '= 子', '-> END'].join('\n'),
    })
    const l = layout(g)
    const yi = l.nodes.find((n) => n.id === '乙')!
    const sub = yi.laidStitches.find((s) => s.name === '子')!
    const e = l.edges.find((x) => x.from === '甲')!
    // toAnchor 落在子节点行中线，而非 knot 头中线
    expect(e.points[1]!.y).toBeCloseTo(sub.y + sub.h / 2, 1)
    expect(e.points[1]!.y).not.toBeCloseTo(yi.y + yi.h / 2, 1)
  })

  it('collapseStitches 折叠子节点明细', () => {
    const g = graphOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '= 子一', '正文', '= 子二', '正文', '-> END'].join('\n'),
    })
    const full = layout(g)
    const collapsed = layout(g, { collapseStitches: true })
    const jiaFull = full.nodes.find((n) => n.id === '甲')!
    const jiaCol = collapsed.nodes.find((n) => n.id === '甲')!
    expect(jiaFull.laidStitches.length).toBe(2)
    expect(jiaCol.laidStitches.length).toBe(0)
    expect(jiaCol.h).toBeLessThan(jiaFull.h) // 折叠后更矮
  })

  it('手动坐标同时移动 knot、stitch 出入边和 END，保留原始布局', () => {
    const g = graphOf({
      'main.kin': '-> 甲.子\n=== 甲 ===\n= 子\n-> 乙\n=== 乙 ===\n-> END',
    })
    const base = layout(g)
    const before = structuredClone(base)
    const moved = withNodePositions(base, new Map([
      ['甲', { x: -100, y: -50 }], ['END', { x: 1000, y: 500 }],
    ]))
    const jia = moved.nodes.find((n) => n.id === '甲')!
    expect(jia.laidStitches[0]).toMatchObject({ x: -94, y: -20 })
    expect(moved.edges.find((e) => e.to === '甲::子')!.points[1]).toEqual({ x: -100, y: -10.5 })
    expect(moved.edges.find((e) => e.from === '甲::子')!.points[0]).toEqual({ x: 84, y: -10.5 })
    expect(moved.edges.find((e) => e.to === 'END')!.points[1]).toEqual({ x: 1000, y: 520 })
    expect(moved.width).toBe(1178) // -100 到 END 右边 1078
    expect(moved.height).toBe(590) // -50 到 END 底边 540
    expect(base).toEqual(before)
  })

  it('手动移动自环与未解析残桩时，两端同步移动', () => {
    const g = graphOf({ 'main.kin': '-> 甲\n=== 甲 ===\n-> 甲' })
    g.edges.push({ id: 'missing', from: '甲', to: '缺失', kind: 'divert', line: 4, resolved: false, target: '缺失' })
    const moved = withNodePositions(layout(g), new Map([['甲', { x: -80, y: 70 }]]))
    expect(moved.edges.find((e) => e.from === '甲' && e.to === '甲')!.points).toEqual([
      { x: 104, y: 89 }, { x: -80, y: 89 },
    ])
    expect(moved.edges.find((e) => e.id === 'missing')!.points).toEqual([
      { x: 104, y: 89 }, { x: 150, y: 89 },
    ])
  })
})
