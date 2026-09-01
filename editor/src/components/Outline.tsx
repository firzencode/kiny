import type { OutlineItem } from '../syntax/kin'

/**
 * 节点导航（Inky 式 knot navigation）。列出全部 `=== 节点 ===` 与其下的 `= 子节点`
 * （子节点缩进一级），点击跳到该行。activeLine 落在某一项的区间内时高亮那一项。
 * 头部计数只数节点——子节点是节点的内部结构，混进去这个数字就答不了「这份文件几个节点」。
 * 纯展示，跳转由 onJump(line) 上抛。
 */
export function Outline({
  nodes,
  activeLine,
  onJump,
  collapsed,
  onToggleCollapse,
}: {
  nodes: OutlineItem[]
  activeLine: number
  onJump: (line: number) => void
  collapsed?: boolean
  onToggleCollapse?: () => void
}) {
  // 按**行号**而非名字定位当前项：节点与子节点重名完全合法（作用域不同），按名字比对会
  // 让两行一起高亮。
  const activeAt = activeItemLine(nodes, activeLine)
  const knotCount = nodes.filter((n) => n.kind === 'knot').length
  return (
    <nav className={'outline' + (collapsed ? ' collapsed' : '')} aria-label="节点导航">
      <div className="outline-head">
        <button
          className={'collapse-btn' + (collapsed ? ' collapsed' : '')}
          aria-label={collapsed ? '展开节点' : '折叠节点'}
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <span className="outline-title">节点</span>
        <span className="outline-tag">{knotCount}</span>
      </div>
      {!collapsed && (nodes.length === 0 ? (
        <div className="outline-empty">尚无节点</div>
      ) : (
        <ul className="outline-list">
          {nodes.map((n) => (
            <li
              key={n.name + ':' + n.line}
              className={'onode' + (n.kind === 'stitch' ? ' ostitch' : '') + (n.line === activeAt ? ' active' : '')}
              onClick={() => onJump(n.line)}
              title={n.kind === 'stitch' && n.parent !== null ? `${n.parent}.${n.name}` : n.name}
            >
              <span className="onode-glyph" aria-hidden>
                {n.kind === 'stitch' ? (
                  <svg width="9" height="9" viewBox="0 0 10 10">
                    <circle cx="5" cy="5" r="2.6" fill="currentColor" />
                  </svg>
                ) : (
                  <svg width="9" height="9" viewBox="0 0 10 10">
                    <path d="M5 0l5 5-5 5-5-5z" fill="currentColor" />
                  </svg>
                )}
              </span>
              <span className="onode-name">{n.name}</span>
              {n.diverts > 0 && <span className="onode-meta">→{n.diverts}</span>}
            </li>
          ))}
        </ul>
      ))}
    </nav>
  )
}

/** 找出 activeLine 落入的那一项的行号（最后一个 line ≤ activeLine 的项）。 */
function activeItemLine(nodes: OutlineItem[], activeLine: number): number | null {
  let at: number | null = null
  for (const n of nodes) {
    if (n.line <= activeLine) at = n.line
    else break
  }
  return at
}
