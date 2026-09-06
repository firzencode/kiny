import { useState } from 'react'
import type { KinCommandDescriptor } from '@kiny/engine'
import { commandByName } from '../commands/catalog'

export interface FavoriteCommandsProps {
  names: readonly string[]
  enabled: boolean
  disabledReason: string | null
  collapsed?: boolean
  onToggleCollapse?: () => void
  onInsert: (command: KinCommandDescriptor) => void
  onOpenAll: () => void
  onChange: (names: string[]) => void
  onReset: () => void
}

export function FavoriteCommands(p: FavoriteCommandsProps) {
  const [managing, setManaging] = useState(false)
  const commands = p.names.map(commandByName).filter((command): command is KinCommandDescriptor => command !== null)
  const move = (index: number, delta: number) => {
    const next = commands.map((command) => command.name)
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target]!, next[index]!]
    p.onChange(next)
  }
  const remove = (name: string) => p.onChange(commands.map((command) => command.name).filter((item) => item !== name))

  return (
    <nav className={'favorite-commands' + (p.collapsed ? ' collapsed' : '')} aria-label="常用命令">
      <div className="outline-head favorite-commands-head">
        <button
          type="button"
          className={'collapse-btn' + (p.collapsed ? ' collapsed' : '')}
          aria-label={p.collapsed ? '展开常用命令' : '折叠常用命令'}
          aria-expanded={!p.collapsed}
          onClick={p.onToggleCollapse}
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        <span className="outline-title">常用命令</span>
        <span className="outline-tag">{commands.length}</span>
        {!p.collapsed && (
          <button type="button" className="favorite-manage" aria-label="管理常用命令" aria-pressed={managing} onClick={() => setManaging((on) => !on)}>
            {managing ? '完成' : '管理'}
          </button>
        )}
      </div>
      {!p.collapsed && (
        <>
          <div className="favorite-command-list">
            {commands.length === 0 ? (
              <div className="outline-empty">从全部命令中添加</div>
            ) : commands.map((command, index) => (
              <div className="favorite-command-item" key={command.name} title={command.description}>
                <button
                  type="button"
                  className="favorite-command-pick"
                  aria-label={`插入 @${command.name}`}
                  disabled={!p.enabled || managing}
                  title={!p.enabled ? p.disabledReason ?? undefined : command.description}
                  onClick={() => p.onInsert(command)}
                >
                  <span>@{command.name}</span>
                  <code>{command.signature}</code>
                </button>
                {managing && (
                  <div className="favorite-command-actions">
                    <button type="button" aria-label={`上移 @${command.name}`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                    <button type="button" aria-label={`下移 @${command.name}`} disabled={index === commands.length - 1} onClick={() => move(index, 1)}>↓</button>
                    <button type="button" aria-label={`移除 @${command.name}`} onClick={() => remove(command.name)}>×</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="favorite-command-foot">
            {managing && <button type="button" aria-label="恢复默认常用命令" onClick={p.onReset}>恢复默认</button>}
            <button type="button" disabled={!p.enabled} title={!p.enabled ? p.disabledReason ?? undefined : undefined} onClick={() => p.onOpenAll()}>全部命令…</button>
          </div>
        </>
      )}
    </nav>
  )
}
