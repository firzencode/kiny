import type { EdgePoint } from './layout'

const keyFor = (projectDir: string) => `kiny-editor-graph:${projectDir}`

/** 手动布局属于本机编辑偏好，按项目目录隔离，不写入作品。 */
export function loadNodePositions(projectDir?: string | null): Map<string, EdgePoint> {
  if (!projectDir) return new Map()
  try {
    const raw = localStorage.getItem(keyFor(projectDir))
    const data = raw ? JSON.parse(raw) : null
    if (data?.version !== 1 || !Array.isArray(data.positions)) return new Map()
    return new Map(data.positions.filter((entry: unknown) => {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string') return false
      const p = entry[1]
      return p != null && Number.isFinite(p.x) && Number.isFinite(p.y)
    }))
  } catch {
    return new Map()
  }
}

export function saveNodePositions(projectDir: string | null | undefined, positions: ReadonlyMap<string, EdgePoint>): void {
  if (!projectDir) return
  try {
    if (positions.size) localStorage.setItem(keyFor(projectDir), JSON.stringify({ version: 1, positions: [...positions] }))
    else localStorage.removeItem(keyFor(projectDir))
  } catch {
    // 与其它本机视图偏好一致：存储不可用不阻断当前会话中的操作。
  }
}
