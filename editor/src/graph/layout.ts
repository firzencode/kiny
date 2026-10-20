import type { StoryGraph, GraphNode, GraphEdge, GraphStitch } from './buildGraph'
import { END_ID, ownerKnotId } from './buildGraph'

/** 布局后的 stitch（绝对坐标）。 */
export interface LaidOutStitch extends GraphStitch {
  x: number
  y: number
  w: number
  h: number
}

/** 布局后的节点（绝对坐标 + 层号）。 */
export interface LaidOutNode extends GraphNode {
  x: number
  y: number
  w: number
  h: number
  layer: number
  laidStitches: LaidOutStitch[]
}

export interface EdgePoint {
  x: number
  y: number
}

/** 布局后的边（含折线锚点 + 是否回边）。points 为空 = 目标不在图中，不绘连线。 */
export interface LaidOutEdge extends GraphEdge {
  points: EdgePoint[]
  backEdge: boolean
}

export interface GraphLayout {
  nodes: LaidOutNode[]
  edges: LaidOutEdge[]
  width: number
  height: number
}

/** 在自动布局上覆盖手动坐标；拖动只重算平移与边锚点，不重跑分层算法。 */
export function withNodePositions(base: GraphLayout, positions: ReadonlyMap<string, EdgePoint>): GraphLayout {
  if (!positions.size || !base.nodes.length) return base
  const offsets = new Map<string, EdgePoint>()
  const nodes = base.nodes.map((n) => {
    const p = positions.get(n.id)
    if (!p) return n
    const dx = p.x - n.x
    const dy = p.y - n.y
    offsets.set(n.id, { x: dx, y: dy })
    return { ...n, ...p, laidStitches: n.laidStitches.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })) }
  })
  const edges = base.edges.map((e) => ({
    ...e,
    points: e.points.map((p, i) => {
      const id = i === 0 || !e.resolved ? e.from : e.to
      const d = offsets.get(ownerKnotId(id))
      return d ? { x: p.x + d.x, y: p.y + d.y } : p
    }),
  }))
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  const width = Math.max(...nodes.map((n) => n.x + n.w)) - minX
  const height = Math.max(...nodes.map((n) => n.y + n.h)) - minY
  return { nodes, edges, width, height }
}

export const NODE_W = 184
export const END_W = 78
export const HEADER_H = 30
export const STITCH_H = 22
export const NODE_PAD = 8
export const H_GAP = 92
export const V_GAP = 34

const SEP = '\u0000'

/**
 * 复合分层布局（纯函数，确定性，零依赖）。
 *
 * - 顶层以 knot（+END）为节点构 DAG，DFS 打破回边 → 最长路径分层；层内中位数启发式减交叉。
 * - 容器内 stitch 按文档顺序竖排。
 * - 边锚点：stitch 体内 divert 锚到该 stitch 的行锚点，knot 体内 divert 锚到 knot 头；回边异标。
 * - `collapseStitches`（大项目降级）→ 折叠 stitch 明细，节点只留头部、边回落到 knot 锚。
 */
export function layout(graph: StoryGraph, opts: { collapseStitches?: boolean } = {}): GraphLayout {
  const collapse = opts.collapseStitches ?? false
  const { nodes } = graph
  if (nodes.length === 0) return { nodes: [], edges: [], width: 0, height: 0 }

  const rank = new Map<string, number>() // 节点在 nodes 中的稳定序（确定性 tie-break）
  nodes.forEach((n, i) => rank.set(n.id, i))
  const nodeById = new Map(nodes.map((n) => [n.id, n]))

  // ---- 节点级邻接（去重、去自环）----
  const out = new Map<string, Set<string>>()
  for (const n of nodes) out.set(n.id, new Set())
  for (const e of graph.edges) {
    if (!e.resolved) continue
    const a = ownerKnotId(e.from)
    const b = e.to === END_ID ? END_ID : ownerKnotId(e.to)
    if (a === b) continue
    if (!nodeById.has(a) || !nodeById.has(b)) continue
    out.get(a)!.add(b)
  }

  // ---- DFS 打破回边，得 DAG ----
  const color = new Map<string, number>() // 0 白 1 灰 2 黑
  for (const n of nodes) color.set(n.id, 0)
  const backEdges = new Set<string>()
  const dagOut = new Map<string, string[]>()
  for (const n of nodes) dagOut.set(n.id, [])
  const sorted = (ids: Iterable<string>) => [...ids].sort((a, b) => rank.get(a)! - rank.get(b)!)
  const stack: Array<{ u: string; it: string[]; i: number }> = []
  const dfs = (root: string) => {
    // 迭代式 DFS（避免深图爆栈），行为等价递归前序。
    color.set(root, 1)
    stack.push({ u: root, it: sorted(out.get(root)!), i: 0 })
    while (stack.length) {
      const frame = stack[stack.length - 1]!
      if (frame.i >= frame.it.length) {
        color.set(frame.u, 2)
        stack.pop()
        continue
      }
      const v = frame.it[frame.i++]!
      if (color.get(v) === 1) {
        backEdges.add(frame.u + SEP + v) // 指向灰节点 = 回边
      } else {
        dagOut.get(frame.u)!.push(v)
        if (color.get(v) === 0) {
          color.set(v, 1)
          stack.push({ u: v, it: sorted(out.get(v)!), i: 0 })
        }
      }
    }
  }
  for (const n of nodes) if (color.get(n.id) === 0) dfs(n.id)

  // ---- 最长路径分层（Kahn 拓扑）----
  const indeg = new Map<string, number>()
  for (const n of nodes) indeg.set(n.id, 0)
  for (const [, vs] of dagOut) for (const v of vs) indeg.set(v, indeg.get(v)! + 1)
  const layerOf = new Map<string, number>()
  for (const n of nodes) layerOf.set(n.id, 0)
  const work = new Map(indeg)
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id)
  while (queue.length) {
    const u = queue.shift()!
    for (const v of dagOut.get(u)!) {
      layerOf.set(v, Math.max(layerOf.get(v)!, layerOf.get(u)! + 1))
      work.set(v, work.get(v)! - 1)
      if (work.get(v) === 0) queue.push(v)
    }
  }

  const maxLayer = Math.max(...nodes.map((n) => layerOf.get(n.id)!))
  const layers: string[][] = Array.from({ length: maxLayer + 1 }, () => [])
  for (const n of nodes) layers[layerOf.get(n.id)!]!.push(n.id) // 初始序 = 节点序

  // ---- 层内中位数启发式减交叉（上下往返若干趟）----
  const upNbr = new Map<string, string[]>()
  const downNbr = new Map<string, string[]>()
  for (const n of nodes) {
    upNbr.set(n.id, [])
    downNbr.set(n.id, [])
  }
  for (const [u, vs] of dagOut)
    for (const v of vs) {
      downNbr.get(u)!.push(v)
      upNbr.get(v)!.push(u)
    }
  const positions = () => {
    const p = new Map<string, number>()
    for (const ly of layers) ly.forEach((id, i) => p.set(id, i))
    return p
  }
  for (let iter = 0; iter < 4; iter++) {
    const pos = positions()
    const useUp = iter % 2 === 0
    for (const arr of layers) {
      const orig = new Map(arr.map((id, i) => [id, i]))
      const bary = new Map<string, number>()
      arr.forEach((id, i) => {
        const nb = (useUp ? upNbr.get(id)! : downNbr.get(id)!).map((x) => pos.get(x)!)
        bary.set(id, nb.length ? nb.reduce((s, x) => s + x, 0) / nb.length : i)
      })
      arr.sort((a, b) => bary.get(a)! - bary.get(b)! || orig.get(a)! - orig.get(b)!)
    }
  }

  // ---- 赋坐标 ----
  const heightOf = (n: GraphNode) => {
    if (n.kind === 'end') return 40
    const sc = collapse ? 0 : n.stitches.length
    return HEADER_H + sc * STITCH_H + (sc ? NODE_PAD : 8)
  }
  const widthOf = (n: GraphNode) => (n.kind === 'end' ? END_W : NODE_W)

  const colX: number[] = []
  {
    let x = 0
    for (let L = 0; L <= maxLayer; L++) {
      colX[L] = x
      x += NODE_W + H_GAP
    }
  }
  const laid = new Map<string, LaidOutNode>()
  for (let L = 0; L <= maxLayer; L++) {
    let y = 0
    for (const id of layers[L]!) {
      const n = nodeById.get(id)!
      const w = widthOf(n)
      const h = heightOf(n)
      const laidStitches: LaidOutStitch[] = collapse
        ? []
        : n.stitches.map((st, i) => ({
            ...st,
            x: colX[L]! + 6,
            y: y + HEADER_H + i * STITCH_H,
            w: w - 12,
            h: STITCH_H - 3,
          }))
      laid.set(id, { ...n, x: colX[L]!, y, w, h, layer: L, laidStitches })
      y += h + V_GAP
    }
  }

  // ---- 边锚点 ----
  const fromAnchor = (fromId: string): EdgePoint => {
    const owner = ownerKnotId(fromId)
    const n = laid.get(owner)!
    if (fromId !== owner) {
      const s = n.laidStitches.find((x) => x.id === fromId)
      if (s) return { x: n.x + n.w, y: s.y + s.h / 2 }
    }
    return { x: n.x + n.w, y: n.y + n.h / 2 }
  }
  const toAnchor = (toId: string): EdgePoint => {
    const owner = ownerKnotId(toId)
    const n = laid.get(owner)!
    if (toId !== owner && toId !== END_ID) {
      const s = n.laidStitches.find((x) => x.id === toId)
      if (s) return { x: n.x, y: s.y + s.h / 2 }
    }
    return { x: n.x, y: n.y + n.h / 2 }
  }

  const outEdges: LaidOutEdge[] = []
  for (const e of graph.edges) {
    const a = ownerKnotId(e.from)
    if (!e.resolved) {
      // 未解析：从源锚点甩出一段红色残桩（无目标节点）。
      if (laid.has(a)) {
        const p1 = fromAnchor(e.from)
        outEdges.push({ ...e, points: [p1, { x: p1.x + 46, y: p1.y }], backEdge: false })
      } else {
        outEdges.push({ ...e, points: [], backEdge: false })
      }
      continue
    }
    const b = e.to === END_ID ? END_ID : ownerKnotId(e.to)
    if (!laid.has(a) || !laid.has(b)) {
      outEdges.push({ ...e, points: [], backEdge: false })
      continue
    }
    const isBack = a === b || backEdges.has(a + SEP + b) || laid.get(b)!.layer <= laid.get(a)!.layer
    outEdges.push({ ...e, points: [fromAnchor(e.from), toAnchor(e.to)], backEdge: isBack })
  }

  let width = 0
  let height = 0
  for (const n of laid.values()) {
    width = Math.max(width, n.x + n.w)
    height = Math.max(height, n.y + n.h)
  }

  return { nodes: [...laid.values()], edges: outEdges, width, height }
}
