import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FavoriteCommands } from './FavoriteCommands'

function props(overrides: Partial<Parameters<typeof FavoriteCommands>[0]> = {}) {
  return {
    names: ['bg_show', 'sleep'],
    enabled: true,
    disabledReason: null,
    collapsed: false,
    onToggleCollapse: vi.fn(),
    onInsert: vi.fn(),
    onOpenAll: vi.fn(),
    onChange: vi.fn(),
    onReset: vi.fn(),
    ...overrides,
  }
}

describe('FavoriteCommands', () => {
  it('普通态展示目录元数据并点击插入，底部打开全部命令', async () => {
    const p = props()
    render(<FavoriteCommands {...p} />)
    await userEvent.click(screen.getByRole('button', { name: '插入 @bg_show' }))
    expect(p.onInsert).toHaveBeenCalledWith(expect.objectContaining({ name: 'bg_show' }))
    await userEvent.click(screen.getByRole('button', { name: '全部命令…' }))
    expect(p.onOpenAll).toHaveBeenCalled()
  })

  it('管理态可移动、移除和恢复默认，首尾边界禁用', async () => {
    const p = props()
    render(<FavoriteCommands {...p} />)
    await userEvent.click(screen.getByRole('button', { name: '管理常用命令' }))
    expect(screen.getByRole('button', { name: '上移 @bg_show' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '下移 @sleep' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: '下移 @bg_show' }))
    expect(p.onChange).toHaveBeenCalledWith(['sleep', 'bg_show'])
    await userEvent.click(screen.getByRole('button', { name: '移除 @sleep' }))
    expect(p.onChange).toHaveBeenCalledWith(['bg_show'])
    await userEvent.click(screen.getByRole('button', { name: '恢复默认常用命令' }))
    expect(p.onReset).toHaveBeenCalled()
  })

  it('显式空列表保持空态，并能打开全部命令添加', async () => {
    const p = props({ names: [] })
    render(<FavoriteCommands {...p} />)
    expect(screen.getByText('从全部命令中添加')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '全部命令…' }))
    expect(p.onOpenAll).toHaveBeenCalled()
  })

  it('非 Kin 或只读时插入与全部命令入口禁用并说明原因', () => {
    render(<FavoriteCommands {...props({ enabled: false, disabledReason: '请先打开 Kin 脚本' })} />)
    expect(screen.getByRole('button', { name: '插入 @bg_show' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '全部命令…' })).toBeDisabled()
    expect(screen.getAllByTitle('请先打开 Kin 脚本').length).toBeGreaterThan(0)
  })
})
