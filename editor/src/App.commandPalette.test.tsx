import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorSelection } from '@codemirror/state'
import { describe, expect, it, beforeEach } from 'vitest'
import { App } from './App'
import { SETTINGS_KEY } from './state/settings'
import { cmView, editorValue, fileMenu, gw, resetAppTestEnvironment } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

async function openProject(files?: Record<string, string>) {
  render(<App gateway={gw(files)} />)
  await fileMenu('打开项目...')
  await screen.findAllByText('雾港')
}

function pressPalette() {
  fireEvent.keyDown(window, { key: 'P', ctrlKey: true, shiftKey: true })
}

describe('App · Kin 命令面板', () => {
  it('默认快捷键打开同一面板并聚焦；再次按快捷键重新聚焦全选，其他全局快捷键不穿透', async () => {
    await openProject()
    act(() => pressPalette())
    const dialog = await screen.findByRole('dialog', { name: 'Kin 命令' })
    const input = within(dialog).getByRole('combobox', { name: '搜索 Kin 命令' }) as HTMLInputElement
    await userEvent.type(input, 'sleep')
    input.blur()
    act(() => pressPalette())
    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(5)
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true })
    expect(screen.getByRole('dialog', { name: 'Kin 命令' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '新建项目' })).toBeNull()
  })

  it('面板 Enter 插入完整模板、标脏并聚焦编辑器', async () => {
    await openProject({ '/proj/main.kin': '前文后文' })
    const view = cmView()
    act(() => view.dispatch({ selection: EditorSelection.cursor(2) }))
    act(() => pressPalette())
    const input = await screen.findByRole('combobox', { name: '搜索 Kin 命令' })
    await userEvent.type(input, 'sleep')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(editorValue()).toBe('前文\n@sleep(1000)\n后文'))
    expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull()
    expect(document.activeElement).toBe(cmView().contentDOM)
    expect(screen.getByText('● 未保存')).toBeInTheDocument()
  })

  it('左栏默认六项直接来自 engine；点击常用项插入，星标修改只写本机设置不标脏', async () => {
    await openProject({ '/proj/main.kin': '' })
    const favorites = screen.getByRole('navigation', { name: '常用命令' })
    expect(within(favorites).getAllByRole('button', { name: /^插入 @/ }).map((button) => button.getAttribute('aria-label'))).toEqual([
      '插入 @bg_show', '插入 @bgm_play', '插入 @sfx', '插入 @img', '插入 @clear', '插入 @sleep',
    ])
    await userEvent.click(within(favorites).getByRole('button', { name: '插入 @clear' }))
    expect(editorValue()).toBe('@clear()')

    // 先保存清掉插入造成的 dirty，再证明加星本身不重新标脏。
    await fileMenu('保存')
    await waitFor(() => expect(screen.queryByText('● 未保存')).toBeNull())
    act(() => pressPalette())
    await userEvent.click(screen.getByRole('button', { name: '添加 @bg_hide 到常用命令' }))
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).favoriteCommands).toContain('bg_hide')
    expect(screen.queryByText('● 未保存')).toBeNull()
  })

  it('非 .kin 文件保留菜单和侧栏入口但禁用，且不会修改缓冲', async () => {
    await openProject({ '/proj/main.kin': '正文', '/proj/notes.css': 'body {}' })
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('notes.css'))
    await waitFor(() => expect(editorValue()).toBe('body {}'))
    await userEvent.click(screen.getByRole('menuitem', { name: '编辑' }))
    const menu = await screen.findByRole('menuitem', { name: '插入 Kin 命令…' })
    expect(menu).toHaveAttribute('aria-disabled', 'true')
    expect(menu).toHaveAttribute('title', '请先打开 Kin 脚本')
    expect(screen.getByRole('button', { name: '插入 @bg_show' })).toBeDisabled()
    act(() => pressPalette())
    expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull()
    expect(editorValue()).toBe('body {}')
  })

  it('启动页快捷键 no-op，不延迟到打开项目后弹出', async () => {
    render(<App gateway={gw()} />)
    act(() => pressPalette())
    expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull()
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull()
  })

  it('沿用快捷键设置改绑，取消后恢复触发前编辑器焦点', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ shortcuts: { insertKinCommand: 'Mod+Alt+P' } }))
    await openProject()
    cmView().focus()
    act(() => { fireEvent.keyDown(window, { key: 'P', ctrlKey: true, altKey: true }) })
    const dialog = await screen.findByRole('dialog', { name: 'Kin 命令' })
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(cmView().contentDOM))
  })

  it('从编辑菜单取消后把焦点恢复到仍挂载的编辑菜单按钮', async () => {
    await openProject()
    const editMenu = screen.getByRole('menuitem', { name: '编辑' })
    await userEvent.click(editMenu)
    await userEvent.click(await screen.findByRole('menuitem', { name: '插入 Kin 命令…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Kin 命令' })
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Escape' })
    await waitFor(() => expect(editMenu).toHaveFocus())
  })

  it('从左栏全部命令取消后把焦点恢复到入口按钮', async () => {
    await openProject()
    const favorites = screen.getByRole('navigation', { name: '常用命令' })
    const trigger = within(favorites).getByRole('button', { name: '全部命令…' })
    await userEvent.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Kin 命令' })
    fireEvent.keyDown(within(dialog).getByRole('combobox'), { key: 'Escape' })
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('面板打开后活动文件失效会立即关闭且不改旧缓冲', async () => {
    await openProject({ '/proj/main.kin': '正文', '/proj/notes.css': 'body {}' })
    act(() => pressPalette())
    await screen.findByRole('dialog', { name: 'Kin 命令' })
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.click(within(explorer).getByText('notes.css'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull())
    expect(editorValue()).toBe('body {}')
    expect(screen.queryByText('● 未保存')).toBeNull()
  })

  it('面板打开后切到另一个 Kin 文件也立即关闭，不把 Enter 写进新目标', async () => {
    await openProject({ '/proj/main.kin': '主线', '/proj/chapter.kin': '章节' })
    act(() => pressPalette())
    await screen.findByRole('dialog', { name: 'Kin 命令' })
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.click(within(explorer).getByText('chapter.kin'))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kin 命令' })).toBeNull())
    expect(editorValue()).toBe('章节')
    expect(screen.queryByText('● 未保存')).toBeNull()
  })
})
