import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CommandPalette } from './CommandPalette'

function props(overrides: Partial<Parameters<typeof CommandPalette>[0]> = {}) {
  return {
    open: true,
    focusToken: 1,
    favoriteNames: [] as string[],
    onToggleFavorite: vi.fn(),
    onSelect: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  }
}

describe('CommandPalette', () => {
  it('打开后聚焦搜索框，暴露 combobox/listbox 与目录首项 active descendant', () => {
    render(<CommandPalette {...props()} />)
    const input = screen.getByRole('combobox', { name: '搜索 Kin 命令' })
    expect(input).toHaveFocus()
    expect(input).toHaveAttribute('aria-controls', 'kin-command-results')
    expect(input.getAttribute('aria-activedescendant')).toMatch(/^kin-command-option-/)
    expect(screen.getByRole('listbox', { name: 'Kin 命令结果' })).toBeInTheDocument()
  })

  it('搜索中文用途、上下移动并 Enter 选择；无结果时 Enter no-op', async () => {
    const p = props()
    render(<CommandPalette {...p} />)
    const input = screen.getByRole('combobox', { name: '搜索 Kin 命令' })
    await userEvent.type(input, '背景音乐')
    expect(screen.getByText('@bgm_play')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(p.onSelect).toHaveBeenCalledTimes(1)

    await userEvent.clear(input)
    await userEvent.type(input, '绝无结果')
    expect(screen.getByText('没有找到匹配命令')).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(p.onSelect).toHaveBeenCalledTimes(1)
  })

  it('键盘移动会把后半段活动项滚入可视区', () => {
    render(<CommandPalette {...props()} />)
    const input = screen.getByRole('combobox', { name: '搜索 Kin 命令' })
    const target = document.getElementById('kin-command-option-text_speed')!
    target.scrollIntoView = vi.fn()
    for (let i = 0; i < 10; i++) fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
    expect(input).toHaveAttribute('aria-activedescendant', target.id)
  })

  it('Escape 取消，鼠标点击结果选择', async () => {
    const p = props()
    render(<CommandPalette {...p} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(p.onClose).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: '插入 @clear' }))
    expect(p.onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: 'clear' }))
  })

  it('星标只更新常用状态，不插入也不关闭', async () => {
    const p = props()
    render(<CommandPalette {...p} />)
    await userEvent.click(screen.getByRole('button', { name: '添加 @bg_show 到常用命令' }))
    expect(p.onToggleFavorite).toHaveBeenCalledWith('bg_show')
    expect(p.onSelect).not.toHaveBeenCalled()
    expect(p.onClose).not.toHaveBeenCalled()
  })

  it('focusToken 变化时重新聚焦并全选查询，Shift+Tab 从首项环回末项', async () => {
    const p = props()
    const { rerender } = render(<CommandPalette {...p} />)
    const input = screen.getByRole('combobox', { name: '搜索 Kin 命令' }) as HTMLInputElement
    await userEvent.type(input, 'sleep')
    input.setSelectionRange(0, 0)
    rerender(<CommandPalette {...p} focusToken={2} />)
    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(5)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Tab', shiftKey: true })
    expect(screen.getByRole('button', { name: '关闭 Kin 命令' })).toHaveFocus()
  })
})
