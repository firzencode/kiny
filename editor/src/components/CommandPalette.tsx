import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { KinCommandDescriptor } from '@kiny/engine'
import { filterCommands } from '../commands/catalog'

export interface CommandPaletteProps {
  open: boolean
  focusToken?: number
  favoriteNames: readonly string[]
  onToggleFavorite: (name: string) => void
  onSelect: (command: KinCommandDescriptor) => void
  onClose: () => void
}

export function CommandPalette(p: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef(new Map<string, HTMLDivElement>())
  const wasOpen = useRef(false)
  const results = useMemo(() => filterCommands(query), [query])
  const favoriteSet = useMemo(() => new Set(p.favoriteNames), [p.favoriteNames])

  useEffect(() => {
    if (p.open && !wasOpen.current) {
      setQuery('')
      setActive(0)
    }
    wasOpen.current = p.open
  }, [p.open])

  useEffect(() => {
    if (!p.open) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [p.open, p.focusToken])

  useEffect(() => {
    setActive((index) => results.length === 0 ? 0 : Math.min(index, results.length - 1))
  }, [results.length])

  useEffect(() => {
    if (!p.open) return
    const command = results[active]
    if (command) optionRefs.current.get(command.name)?.scrollIntoView?.({ block: 'nearest' })
  }, [p.open, results, active])

  if (!p.open) return null

  const move = (delta: number) => {
    if (results.length === 0) return
    setActive((index) => (index + delta + results.length) % results.length)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      p.onClose()
      return
    }
    if (event.key === 'Tab') {
      const focusable = [...(dialogRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])]
      if (focusable.length === 0) return
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
      return
    }
    if (event.target !== inputRef.current) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      move(event.key === 'ArrowDown' ? 1 : -1)
    } else if (event.key === 'Enter' && results[active]) {
      event.preventDefault()
      p.onSelect(results[active])
    }
  }

  const activeId = results[active] ? `kin-command-option-${results[active]!.name}` : undefined
  return (
    <div className="help-scrim command-palette-scrim" onClick={p.onClose}>
      <div
        ref={dialogRef}
        className="help-dlg command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Kin 命令"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="command-palette-head">
          <div className="command-palette-title">Kin 命令</div>
          <input
            ref={inputRef}
            className="search-input command-palette-input"
            role="combobox"
            aria-label="搜索 Kin 命令"
            aria-controls="kin-command-results"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            value={query}
            placeholder="搜索名称、签名或用途"
            onChange={(event) => { setQuery(event.target.value); setActive(0) }}
          />
        </div>
        {results.length === 0 ? (
          <div className="command-palette-empty">没有找到匹配命令</div>
        ) : (
          <div id="kin-command-results" className="command-palette-results" role="listbox" aria-label="Kin 命令结果">
            {results.map((command, index) => {
              const favorite = favoriteSet.has(command.name)
              return (
                <div
                  ref={(node) => {
                    if (node) optionRefs.current.set(command.name, node)
                    else optionRefs.current.delete(command.name)
                  }}
                  id={`kin-command-option-${command.name}`}
                  key={command.name}
                  className={'command-palette-option' + (index === active ? ' active' : '')}
                  role="option"
                  aria-selected={index === active}
                >
                  <button
                    type="button"
                    className="command-palette-pick"
                    aria-label={`插入 @${command.name}`}
                    // 只响应真实指针移动；键盘 scrollIntoView 把项目移到静止指针下时不能抢走 active。
                    onPointerMove={() => setActive(index)}
                    onClick={() => p.onSelect(command)}
                  >
                    <span className="command-palette-name">@{command.name}</span>
                    <code className="command-palette-signature">{command.signature}</code>
                    <span className="command-palette-description">{command.description}</span>
                  </button>
                  <button
                    type="button"
                    className={'command-favorite' + (favorite ? ' on' : '')}
                    aria-label={favorite ? `从 @${command.name} 移出常用命令` : `添加 @${command.name} 到常用命令`}
                    aria-pressed={favorite}
                    title={favorite ? '从常用命令移除' : '添加到常用命令'}
                    onClick={() => p.onToggleFavorite(command.name)}
                  >
                    {favorite ? '★' : '☆'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
        <button type="button" className="help-dlg-close" aria-label="关闭 Kin 命令" onClick={p.onClose}>×</button>
      </div>
    </div>
  )
}
