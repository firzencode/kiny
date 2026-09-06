import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { SETTINGS_KEY } from './state/settings'
import { resetAppTestEnvironment, editorValue, typeInEditor, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 设置弹窗', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('style')
    document.documentElement.removeAttribute('data-theme')
  })

  // 设置经菜单栏进入，而菜单栏只在有项目时渲染（启动页无菜单）：先确保项目已打开。
  async function openSettings() {
    if (!screen.queryByRole('menuitem', { name: '视图' })) await fileMenu('打开项目...')
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: '设置...' }))
  }

  it('视图菜单「设置...」打开弹窗', async () => {
    render(<App gateway={gw()} />)
    await openSettings()
    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()
  })

  it('改代码字号 → 保存 → 写 CSS 变量 + localStorage', async () => {
    render(<App gateway={gw()} />)
    await openSettings()
    await userEvent.click(screen.getByRole('button', { name: '增大代码字号' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('14px')
    expect(JSON.parse(localStorage.getItem('kiny-editor-settings')!).codeSize).toBe(14)
  })

  it('改代码字号 → 取消 → CSS 变量与 localStorage 不变（仍是默认 13）', async () => {
    render(<App gateway={gw()} />)
    await openSettings()
    await userEvent.click(screen.getByRole('button', { name: '增大代码字号' }))
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('13px')
    expect(JSON.parse(localStorage.getItem('kiny-editor-settings')!).codeSize).toBe(13)
  })

  it('Ctrl+, 打开设置', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...') // 设置弹窗随 workbench 挂载，先进项目
    await screen.findAllByText('雾港')
    fireEvent.keyDown(window, { key: ',', ctrlKey: true })
    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()
  })

  it('Ctrl+= 即时放大代码字号 + 持久化（不经弹窗）', async () => {
    render(<App gateway={gw()} />)
    fireEvent.keyDown(window, { key: '=', ctrlKey: true })
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('14px')
    expect(JSON.parse(localStorage.getItem('kiny-editor-settings')!).codeSize).toBe(14)
  })

  it('Ctrl+0 重置代码字号回默认', async () => {
    render(<App gateway={gw()} />)
    fireEvent.keyDown(window, { key: '=', ctrlKey: true })
    fireEvent.keyDown(window, { key: '0', ctrlKey: true })
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('13px')
  })

  it('保存后重新挂载 → 从 localStorage 恢复字号', async () => {
    const { unmount } = render(<App gateway={gw()} />)
    await openSettings()
    await userEvent.click(screen.getByRole('button', { name: '增大代码字号' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    unmount()
    document.documentElement.removeAttribute('style')
    render(<App gateway={gw()} />)
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('14px')
  })

  it('设置弹窗打开时 Ctrl+= 不修改已提交的 settings（commit-model 守卫）', async () => {
    render(<App gateway={gw()} />)
    await openSettings()
    expect(await screen.findByRole('dialog', { name: '设置' })).toBeInTheDocument()
    // 弹窗打开期间 Ctrl+= 不应触发全局 zoom，CSS 变量应保持初始值
    fireEvent.keyDown(window, { key: '=', ctrlKey: true })
    expect(document.documentElement.style.getPropertyValue('--code-size')).toBe('13px')
    // Escape 应关闭弹窗（弹窗自己的监听器不受影响）
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull()
  })
})

describe('App 布局快照（保存 / 恢复布局）', () => {
  beforeEach(() => { localStorage.clear() })

  // 视图菜单只在有项目时渲染（启动页无菜单栏）：先确保项目已打开。
  async function viewMenu(item: string) {
    if (!screen.queryByRole('menuitem', { name: '视图' })) await fileMenu('打开项目...')
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: item }))
  }
  const readView = () => JSON.parse(localStorage.getItem('kiny-editor-view') || '{}')

  it('保存当前布局：写入 kiny-editor-view-saved 且等于当前 view，并弹成功提示', async () => {
    render(<App gateway={gw()} />)
    // 先调乱一处布局（关右侧面板），使当前 view 区别于默认
    await viewMenu('预览 / 结构图面板')
    expect(readView().preview).toBe(false)
    await viewMenu('保存当前布局')
    expect(await screen.findByText('已保存当前布局')).toBeInTheDocument()
    const saved = JSON.parse(localStorage.getItem('kiny-editor-view-saved')!)
    expect(saved.preview).toBe(false)
    expect(saved).toEqual(readView())
  })

  it('未存过快照时视图菜单不出现「恢复我的布局」，保存后出现', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...') // 菜单栏随 workbench 挂载，先进项目
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    expect(await screen.findByRole('menuitem', { name: '保存当前布局' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: '恢复我的布局' })).not.toBeInTheDocument()
    await userEvent.click(await screen.findByRole('menuitem', { name: '保存当前布局' }))
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    expect(await screen.findByRole('menuitem', { name: '恢复我的布局' })).toBeInTheDocument()
  })

  it('恢复我的布局：把 view 还原为已存快照', async () => {
    render(<App gateway={gw()} />)
    await viewMenu('预览 / 结构图面板')  // preview: false
    await viewMenu('保存当前布局')        // 快照 preview=false
    await viewMenu('预览 / 结构图面板')  // 再调乱回 preview: true
    expect(readView().preview).toBe(true)
    await viewMenu('恢复我的布局')
    await waitFor(() => expect(readView().preview).toBe(false))
  })

  it('恢复默认布局：把 view 还原为出厂默认', async () => {
    render(<App gateway={gw()} />)
    await viewMenu('预览 / 结构图面板')  // preview: false（默认是 true）
    await viewMenu('语义着色')            // highlight: false（默认是 true）
    expect(readView().preview).toBe(false)
    await viewMenu('恢复默认布局')
    await waitFor(() => {
      const v = readView()
      expect(v.preview).toBe(true)
      expect(v.highlight).toBe(true)
    })
  })

  it('前向兼容：saved 快照缺字段时，恢复后该字段取默认', async () => {
    // 预置一份缺 sidebarWidth 的旧快照
    localStorage.setItem('kiny-editor-view-saved', JSON.stringify({ preview: false }))
    render(<App gateway={gw()} />)
    await viewMenu('恢复我的布局')
    await waitFor(() => {
      const v = readView()
      expect(v.preview).toBe(false)     // 快照里有 → 生效
      expect(v.sidebarWidth).toBe(232)  // 快照缺 → 取 DEFAULT_VIEW 默认
    })
  })
})

describe('App 预览随机种子（T029）', () => {
  beforeEach(() => { localStorage.clear() })
  const seedText = () => screen.getByText(/^种子 #/).textContent

  it('确定性模式（默认）：↺ 重开预览种子恒为 #5eed', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    expect(await screen.findByText('种子 #5eed')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '↺ 重开预览' }))
    // ↺ 后仍确定性回落固定种子
    expect(screen.getByText('种子 #5eed')).toBeInTheDocument()
  })

  it('随机模式：↺ 重开预览换新随机种子（stub Math.random）', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ previewRandomSeed: true }))
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.5) // → floor(0.5*2^32)>>>0 = 0x80000000
    try {
      render(<App gateway={gw()} />)
      await fileMenu('打开项目...')
      // 开档时未 ↺，仍是初始固定种子
      expect(await screen.findByText('种子 #5eed')).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: '↺ 重开预览' }))
      expect(await screen.findByText('种子 #80000000')).toBeInTheDocument()
    } finally { rnd.mockRestore() }
  })

  it('随机模式下编辑期种子稳定：敲键重算不换种子', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ previewRandomSeed: true }))
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    try {
      render(<App gateway={gw()} />)
      await fileMenu('打开项目...')
      await screen.findByText('种子 #5eed')
      await typeInEditor('x') // 编辑触发防抖校验 + recompute
      await waitFor(() => expect(editorValue()).toContain('x'))
      // 编辑期 recompute 读 seedRef、绝不 reseed → 种子仍固定
      expect(seedText()).toBe('种子 #5eed')
    } finally { rnd.mockRestore() }
  })
})

describe('工作台 grid 布局：面板显隐不错位（T035）', () => {
  // 视图菜单只在有项目时渲染（启动页无菜单栏）：先确保项目已打开。
  async function viewMenu(item: string) {
    if (!screen.queryByRole('menuitem', { name: '视图' })) await fileMenu('打开项目...')
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: item }))
  }
  const gridCol = (sel: string) => (document.querySelector(sel) as HTMLElement | null)?.style.gridColumn
  const colVar = (name: string) => (document.querySelector('.workbench') as HTMLElement).style.getPropertyValue(name)

  it('默认布局：sidebar / editor / 右侧面板各就各列（1/2/3）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    expect(gridCol('.sidebar')).toBe('1')
    expect(gridCol('.editor-col')).toBe('2')
    expect(gridCol('.right-dock')).toBe('3')
  })

  it('右侧面板 tab：默认预览，切到结构图 → 同一列内换成结构图（一次只显示一个）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    // 默认显示预览、无结构图
    expect(document.querySelector('.preview-pane')).not.toBeNull()
    expect(document.querySelector('.story-graph')).toBeNull()
    expect(gridCol('.right-dock')).toBe('3')
    // 切到结构图 → 预览换成结构图，仍在第 3 列
    await userEvent.click(screen.getByRole('button', { name: '结构图' }))
    await waitFor(() => expect(document.querySelector('.story-graph')).not.toBeNull())
    expect(document.querySelector('.preview-pane')).toBeNull()
    expect(gridCol('.right-dock')).toBe('3')
    expect(gridCol('.editor-col')).toBe('2')
    // 切回预览
    await userEvent.click(screen.getByRole('button', { name: '预览' }))
    await waitFor(() => expect(document.querySelector('.preview-pane')).not.toBeNull())
    expect(document.querySelector('.story-graph')).toBeNull()
  })

  it('隐藏侧栏：editor 仍落第 2 列、右侧面板仍第 3 列（不被压进 0px 侧栏轨道）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await viewMenu('节点导航 / 资源管理器')
    await waitFor(() => expect(document.querySelector('.sidebar')).toBeNull())
    expect(gridCol('.editor-col')).toBe('2')
    expect(gridCol('.right-dock')).toBe('3')
  })

  it('隐藏右侧面板：editor 仍落第 2 列，且 --col-editor 变 1fr 撑满（不留半屏空白）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    // 显示时 editor 列按 editorRatio 分（默认 0.5fr），与右侧面板的 0.5fr 之和 = 1
    expect(colVar('--col-editor')).toBe('0.5fr')
    await viewMenu('预览 / 结构图面板')
    await waitFor(() => expect(document.querySelector('.right-dock')).toBeNull())
    expect(gridCol('.editor-col')).toBe('2')
    // 关键：隐藏后 editor 必须是 1fr（孤立的 0.5fr 因 CSS Grid max(1,Σfr) 只填一半、右侧留白）
    expect(colVar('--col-editor')).toBe('1fr')
    expect(colVar('--col-preview')).toBe('0px')
  })

  it('显示 AI 面板：ai 落第 4 列、editor 不动', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await viewMenu('AI 面板')
    await waitFor(() => expect(document.querySelector('.ai-panel')).not.toBeNull())
    expect(gridCol('.ai-panel')).toBe('4')
    expect(gridCol('.editor-col')).toBe('2')
  })
})
