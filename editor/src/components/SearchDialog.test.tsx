import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SearchDialog, type SearchDialogProps } from './SearchDialog'
import { searchProject, type SearchOptions, type SearchOutcome } from '../search/projectSearch'

const OPTS: SearchOptions = { caseSensitive: false, wholeWord: false, regex: false }
const EMPTY: SearchOutcome = { matches: [], error: null, truncated: null }

const FILES = [
  { path: 'a.kin', source: '第一行\n提到码头两个字\n' },
  { path: 'sub/b.kin', source: '码头在这里\n' },
]

function setup(over: Partial<SearchDialogProps> = {}) {
  const props: SearchDialogProps = {
    open: true,
    query: '码头',
    replacement: '旧港',
    options: OPTS,
    outcome: searchProject(FILES, '码头', OPTS),
    onQueryChange: vi.fn(),
    onReplacementChange: vi.fn(),
    onOptionsChange: vi.fn(),
    onJump: vi.fn(),
    onReplaceOne: vi.fn(),
    onReplaceFile: vi.fn(),
    onReplaceAll: vi.fn(),
    onClose: vi.fn(),
    ...over,
  }
  return { props, ...render(<SearchDialog {...props} />) }
}

describe('SearchDialog —— 弹窗外壳', () => {
  it('open=false 时什么都不渲染', () => {
    const { container } = setup({ open: false })
    expect(container.firstChild).toBeNull()
  })

  it('是个模态对话框，打开即聚焦搜索框并全选已有内容', () => {
    setup()
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    const input = screen.getByLabelText('搜索内容') as HTMLInputElement
    expect(document.activeElement).toBe(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('码头'.length)
  })

  it('ESC 关闭', () => {
    const { props } = setup()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(props.onClose).toHaveBeenCalled()
  })

  it('点遮罩关闭，点弹窗内部不关', () => {
    const { props, container } = setup()
    fireEvent.click(screen.getByRole('dialog'))
    expect(props.onClose).not.toHaveBeenCalled()
    fireEvent.click(container.querySelector('.help-scrim')!)
    expect(props.onClose).toHaveBeenCalled()
  })

  it('关闭按钮关闭', () => {
    const { props } = setup()
    fireEvent.click(screen.getByLabelText('关闭'))
    expect(props.onClose).toHaveBeenCalled()
  })

  it('关着的时候不吃 ESC（别的弹窗还要用）', () => {
    const { props } = setup({ open: false })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(props.onClose).not.toHaveBeenCalled()
  })
})

describe('SearchDialog —— 结果呈现', () => {
  it('按文件分组、报出处数与文件数、取末段文件名', () => {
    const { container } = setup()
    expect(screen.getByText('2 处 · 2 个文件')).toBeInTheDocument()
    expect(screen.getByText('a.kin')).toBeInTheDocument()
    expect(screen.getByText('b.kin')).toBeInTheDocument()
    expect(container.querySelectorAll('.search-item')).toHaveLength(2)
  })

  it('命中处高亮，行号可见，前后文原样', () => {
    const { container } = setup()
    const marks = [...container.querySelectorAll('mark.search-hit')].map((n) => n.textContent)
    expect(marks).toEqual(['码头', '码头'])
    expect(screen.getByText('提到', { exact: false })).toBeInTheDocument()
    expect(container.querySelector('.search-line')!.textContent).toBe('2')
  })

  it('点某条命中跳到它所在文件与行', () => {
    const { props, container } = setup()
    fireEvent.click(container.querySelectorAll('.search-item-goto')[0]!)
    expect(props.onJump).toHaveBeenCalledWith('a.kin', 2)
  })

  it('搜索词为空时给引导语而不是「没有找到」', () => {
    setup({ query: '', outcome: EMPTY })
    expect(screen.getByText(/输入内容开始搜索/)).toBeInTheDocument()
    expect(screen.queryByText('没有找到匹配')).not.toBeInTheDocument()
  })

  it('搜了但没命中时明说没找到', () => {
    setup({ query: '不存在的词', outcome: EMPTY })
    expect(screen.getAllByText('没有找到匹配').length).toBeGreaterThan(0)
  })
})

describe('SearchDialog —— 三个开关', () => {
  it('切换大小写 / 正则回传新 options', () => {
    const { props } = setup()
    fireEvent.click(screen.getByLabelText('区分大小写'))
    expect(props.onOptionsChange).toHaveBeenCalledWith({ ...OPTS, caseSensitive: true })
    fireEvent.click(screen.getByLabelText('正则表达式'))
    expect(props.onOptionsChange).toHaveBeenCalledWith({ ...OPTS, regex: true })
  })

  it('中文搜索词下「全词」置灰——JS 的 \\b 对中日韩反向失效，给个会骗人的开关比不给更糟', () => {
    setup({ query: '码头' })
    expect(screen.getByLabelText('全词匹配')).toBeDisabled()
    expect(screen.getByLabelText('全词匹配')).toHaveAttribute('title', '全词只对英文 / 数字词有效')
  })

  it('英文搜索词下「全词」可用', () => {
    const { props } = setup({ query: 'harbor', outcome: EMPTY })
    const btn = screen.getByLabelText('全词匹配')
    expect(btn).toBeEnabled()
    fireEvent.click(btn)
    expect(props.onOptionsChange).toHaveBeenCalledWith({ ...OPTS, wholeWord: true })
  })

  it('正则模式下「全词」置灰并指路直接写 \\b', () => {
    setup({ query: 'harbor', options: { ...OPTS, regex: true }, outcome: EMPTY })
    expect(screen.getByLabelText('全词匹配')).toBeDisabled()
    expect(screen.getByLabelText('全词匹配')).toHaveAttribute('title', '正则模式下请直接在模式里写 \\b')
  })

  it('开关开着却不适用时，如实说这次忽略了它', () => {
    setup({ query: '码头', options: { ...OPTS, wholeWord: true } })
    expect(screen.getByText('全词只对英文 / 数字词有效，本次已忽略该开关')).toBeInTheDocument()
  })
})

describe('SearchDialog —— 不静默的两道闸', () => {
  it('正则非法时显示错误，且不假装「没有找到」', () => {
    setup({ query: '(', options: { ...OPTS, regex: true }, outcome: { matches: [], error: '括号没配对', truncated: null } })
    expect(screen.getByRole('alert')).toHaveTextContent('括号没配对')
    expect(screen.queryByText('没有找到匹配')).not.toBeInTheDocument()
  })

  it('命中到顶时明说结果不完整', () => {
    setup({ outcome: { ...searchProject(FILES, '码头', OPTS), truncated: 'limit' } })
    expect(screen.getByText(/上限.*结果不完整/)).toBeInTheDocument()
  })

  it('超时中止时明说结果不完整', () => {
    setup({ outcome: { ...searchProject(FILES, '码头', OPTS), truncated: 'time' } })
    expect(screen.getByText(/耗时过长.*结果不完整/)).toBeInTheDocument()
  })
})

describe('SearchDialog —— 替换的三个粒度', () => {
  it('单处替换只上报那一处，且不连带触发跳转', () => {
    const { props, container } = setup()
    fireEvent.click(container.querySelectorAll('.search-item-replace')[1]!)
    expect(props.onReplaceOne).toHaveBeenCalledWith(expect.objectContaining({ path: 'sub/b.kin', line: 1 }))
    expect(props.onJump).not.toHaveBeenCalled()
  })

  it('整文件替换上报路径', () => {
    const { props, container } = setup()
    fireEvent.click(container.querySelectorAll('.search-group-replace')[0]!)
    expect(props.onReplaceFile).toHaveBeenCalledWith('a.kin')
  })

  it('全部替换在有命中时可点', () => {
    const { props } = setup()
    fireEvent.click(screen.getByText('全部替换'))
    expect(props.onReplaceAll).toHaveBeenCalled()
  })

  it('无命中时「全部替换」禁用', () => {
    setup({ query: '不存在', outcome: EMPTY })
    expect(screen.getByText('全部替换')).toBeDisabled()
  })
})

describe('SearchDialog —— 输入', () => {
  it('改搜索词 / 替换词分别回传', () => {
    const { props } = setup()
    fireEvent.change(screen.getByLabelText('搜索内容'), { target: { value: '灯塔' } })
    expect(props.onQueryChange).toHaveBeenCalledWith('灯塔')
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '灯台' } })
    expect(props.onReplacementChange).toHaveBeenCalledWith('灯台')
  })

  it('已经开着时再按一次快捷键（focusToken 变）重新聚焦并全选', () => {
    const { rerender, props } = setup({ focusToken: 1 })
    const input = screen.getByLabelText('搜索内容') as HTMLInputElement
    input.blur()
    rerender(<SearchDialog {...props} focusToken={2} />)
    expect(document.activeElement).toBe(input)
    expect(input.selectionEnd).toBe('码头'.length)
  })
})
