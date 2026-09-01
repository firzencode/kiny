import { useEffect, useRef } from 'react'
import { groupMatchesByFile, wholeWordApplicable, type Match, type SearchOptions, type SearchOutcome } from '../search/projectSearch'

/** 项目内路径取文件名（末段）。 */
function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path
}

/** 命中所在行拆成「前 / 命中 / 后」三段，供高亮呈现。 */
function slice(m: Match): [string, string, string] {
  return [m.text.slice(0, m.col), m.text.slice(m.col, m.col + m.length), m.text.slice(m.col + m.length)]
}

export interface SearchDialogProps {
  open: boolean
  query: string
  replacement: string
  options: SearchOptions
  outcome: SearchOutcome
  onQueryChange: (q: string) => void
  onReplacementChange: (r: string) => void
  onOptionsChange: (o: SearchOptions) => void
  /** 点某条命中：跳到那个文件的那一行。弹窗遮着编辑区，故调用方跳完即关。 */
  onJump: (path: string, line: number) => void
  onReplaceOne: (m: Match) => void
  onReplaceFile: (path: string) => void
  onReplaceAll: () => void
  onClose: () => void
  /** 变化即聚焦搜索框并全选（唤起 / 再次按快捷键时用）。 */
  focusToken?: number
}

/**
 * 「在项目中搜索」弹窗：跨文件搜索与替换。纯展示 + 回调，搜索与替换本身在 App 层完成
 * （防抖、批量改缓冲、撤销都属于那一层）。遮罩 / ESC / 点外关闭沿用 HelpDialog 的形态。
 */
export function SearchDialog(p: SearchDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { open, onClose } = p

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [open, p.focusToken])

  if (!open) return null

  const groups = groupMatchesByFile(p.outcome.matches)
  const total = p.outcome.matches.length
  const wwOk = wholeWordApplicable(p.query, p.options.regex)
  const set = (patch: Partial<SearchOptions>) => p.onOptionsChange({ ...p.options, ...patch })

  const toggle = (key: keyof SearchOptions, label: string, glyph: string, disabled = false, title?: string) => (
    <button
      type="button"
      className={'search-toggle' + (p.options[key] && !disabled ? ' on' : '')}
      aria-label={label}
      aria-pressed={p.options[key] && !disabled}
      disabled={disabled}
      title={title ?? label}
      onClick={() => set({ [key]: !p.options[key] } as Partial<SearchOptions>)}
    >
      {glyph}
    </button>
  )

  return (
    <div className="help-scrim" onClick={onClose}>
      <div
        className="help-dlg search-dlg"
        role="dialog"
        aria-modal="true"
        aria-label="在项目中搜索"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="help-dlg-close" aria-label="关闭" onClick={onClose}>
          ×
        </button>
        <div className="search-dlg-head">
          <span className="search-dlg-title">在项目中搜索</span>
          {p.query !== '' && p.outcome.error === null && (
            <span className="search-dlg-count">
              {total === 0 ? '没有找到匹配' : `${total} 处 · ${groups.length} 个文件`}
            </span>
          )}
        </div>

        <div className="search-form">
          <div className="search-row">
            <input
              ref={inputRef}
              className="search-input"
              type="text"
              aria-label="搜索内容"
              placeholder="搜索项目里的全部文本文件"
              value={p.query}
              onChange={(e) => p.onQueryChange(e.target.value)}
            />
            <div className="search-toggles">
              {toggle('caseSensitive', '区分大小写', 'Aa')}
              {toggle(
                'wholeWord',
                '全词匹配',
                'ab',
                !wwOk,
                p.options.regex
                  ? '正则模式下请直接在模式里写 \\b'
                  : wwOk
                    ? '全词匹配'
                    : '全词只对英文 / 数字词有效',
              )}
              {toggle('regex', '正则表达式', '.*')}
            </div>
          </div>
          <div className="search-row">
            <input
              className="search-input"
              type="text"
              aria-label="替换为"
              placeholder="替换为（按字面文本，$1 之类不展开）"
              value={p.replacement}
              onChange={(e) => p.onReplacementChange(e.target.value)}
            />
            <button
              type="button"
              className="search-replace-all"
              disabled={total === 0}
              onClick={p.onReplaceAll}
            >
              全部替换
            </button>
          </div>
          {!wwOk && p.options.wholeWord && (
            <div className="search-note">
              {p.options.regex ? '正则模式下请直接在模式里写 \\b' : '全词只对英文 / 数字词有效，本次已忽略该开关'}
            </div>
          )}
          {p.outcome.error !== null && (
            <div className="search-error" role="alert">
              正则有误：{p.outcome.error}
            </div>
          )}
          {p.outcome.truncated !== null && (
            <div className="search-note search-truncated">
              {p.outcome.truncated === 'limit'
                ? `已达 ${total} 处上限，结果不完整，请缩小搜索范围`
                : '搜索耗时过长已中止（模式可能过于复杂），结果不完整'}
            </div>
          )}
        </div>

        {p.query === '' ? (
          <div className="search-empty">输入内容开始搜索。改动只落编辑缓冲、不写盘，可整体撤销。</div>
        ) : total === 0 && p.outcome.error === null ? (
          <div className="search-empty">没有找到匹配</div>
        ) : (
          <div className="search-results">
            {groups.map((g) => (
              <div key={g.path} className="search-group">
                <div className="search-group-head">
                  <span className="search-group-name" title={g.path}>{fileName(g.path)}</span>
                  <span className="search-group-count">{g.items.length}</span>
                  <button
                    type="button"
                    className="search-group-replace"
                    aria-label={`替换 ${fileName(g.path)} 中的 ${g.items.length} 处`}
                    title="替换本文件全部命中"
                    onClick={() => p.onReplaceFile(g.path)}
                  >
                    ⇄
                  </button>
                </div>
                <ul className="search-items">
                  {g.items.map((m) => {
                    const [pre, hit, post] = slice(m)
                    return (
                      <li key={`${m.line}:${m.col}`} className="search-item">
                        <button
                          type="button"
                          className="search-item-goto"
                          title="跳到这一行"
                          onClick={() => p.onJump(m.path, m.line)}
                        >
                          <span className="search-line">{m.line}</span>
                          <span className="search-text">
                            {pre}
                            <mark className="search-hit">{hit}</mark>
                            {post}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="search-item-replace"
                          aria-label={`替换第 ${m.line} 行这一处`}
                          title="替换这一处"
                          onClick={() => p.onReplaceOne(m)}
                        >
                          ⇄
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
