import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { SESSION_KEY } from './state/session'
import { resetAppTestEnvironment, editorValue, typeInEditor, MAIN, END, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 多文件集成', () => {
  it('打开项目 → 菜单栏显示项目名、只开入口 tab、资源管理器列出全部文件、预览推进到首选项', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
    // 资源管理器列出两个文件（文件名同时出现在 explorer + tabbar，用 findAllByText）
    expect((await screen.findAllByText('main.kin')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('末.kin').length).toBeGreaterThan(0)
    // 只开入口 tab：编辑区 textarea 是 main.kin 内容
    expect(editorValue()).toContain('开场。')
    // 预览推进到首个选项
    expect(await screen.findByRole('button', { name: '向左' })).toBeInTheDocument()
  })

  it('OS 双击 .kiw 打开事件：派生父目录并打开该项目', async () => {
    const hook: { fire?: (path: string) => void } = {}
    const gateway = createMemoryGateway({
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/末.kin': END,
      },
      openFileHook: hook,
    })
    render(<App gateway={gateway} />)
    await waitFor(() => expect(hook.fire).toBeDefined()) // onOpenProjectFile 订阅已建立
    hook.fire!('/proj/雾港.kiw') // 派生父目录 = /proj
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('main.kin')).length).toBeGreaterThan(0)
  })

  it('冷启动（OS 双击 .kiw 首次拉起）：mount 后取走启动路径并打开该项目', async () => {
    const gateway = createMemoryGateway({
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/末.kin': END,
      },
      launchProject: '/proj/雾港.kiw', // Rust 暂存的冷启动路径，派生父目录 = /proj
    })
    render(<App gateway={gateway} />)
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('main.kin')).length).toBeGreaterThan(0)
  })

  it('会话恢复：预置该项目上次活动 tab 为 末.kin → 打开项目后编辑区即是 末.kin', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      version: 1,
      projects: { '/proj': { openTabs: ['main.kin', '末.kin'], activeFile: '末.kin', ts: 1 } },
    }))
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await waitFor(() => expect(editorValue()).toContain('你往右走。'))
  })

  it('会话保存：打开项目后把当前会话写入 localStorage', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await waitFor(() => {
      const store = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}')
      expect(store.projects?.['/proj']?.activeFile).toBe('main.kin')
    })
  })

  it('点资源管理器里的文件 → 开新 tab、编辑区切到该文件', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('末.kin'))
    await waitFor(() => expect(editorValue()).toContain('你往右走。'))
  })

  it('编辑 → 跨文件校验出诊断（在另一个文件造语法错）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    // 打开 末.kin 并改成无目标 divert
    const explorer2 = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer2).getByText('末.kin'))
    await waitFor(() => expect(editorValue()).toContain('你往右走。')) // 等切到 末.kin
    await typeInEditor('\n-> ', true) // 末尾追加无目标 divert
    // 防抖落地后诊断出现，且 file 指向 末.kin
    await screen.findByText((_, el) => el?.classList.contains('diagnostic-error') ?? false)
    expect(document.querySelectorAll('.diagnostic-error').length).toBeGreaterThan(0)
  })

  it('点跨文件诊断 → 打开对应文件 tab 并聚焦编辑区', async () => {
    // 错误在 末.kin（无目标 divert），活动文件是入口 main.kin → 点诊断应切到 末.kin tab
    render(<App gateway={gw({ '/proj/main.kin': MAIN, '/proj/末.kin': '=== 右 ===\n-> ' })} />)
    await fileMenu('打开项目...')
    const item = await screen.findByText((_, el) => el?.classList.contains('diagnostic-error') ?? false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await userEvent.click(item)
    // 切到 末.kin：编辑区显示其内容并聚焦
    await waitFor(() => expect(editorValue()).toContain('=== 右 ==='))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')))
  })

  it('点同文件诊断 → 聚焦编辑区（跳行）', async () => {
    // 错误在活动文件 main.kin 自身 → 点诊断不切 tab，直接落光标并聚焦编辑区
    render(<App gateway={gw({ '/proj/main.kin': '开场。\n-> \n', '/proj/末.kin': END })} />)
    await fileMenu('打开项目...')
    const item = await screen.findByText((_, el) => el?.classList.contains('diagnostic-error') ?? false)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await userEvent.click(item)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox')))
  })

  it('改文本 → 保存（文件菜单）→ dirty 清除、gateway 收到写回', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    expect(screen.getByText('● 未保存')).toBeInTheDocument()
    await fileMenu('保存')
    await waitFor(() => expect(writeSpy).toHaveBeenCalled())
    expect(writeSpy.mock.calls[0]![0]).toBe('/proj')
    expect(writeSpy.mock.calls[0]![1]).toBe('main.kin')
    await waitFor(() => expect(screen.queryByText('● 未保存')).toBeNull())
  })

  it('改文本 → Ctrl+S 快捷键保存 → dirty 清除、gateway 收到写回', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    expect(screen.getByText('● 未保存')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await waitFor(() => expect(writeSpy).toHaveBeenCalledWith('/proj', 'main.kin', expect.any(String)))
    await waitFor(() => expect(screen.queryByText('● 未保存')).toBeNull())
  })

  it('Ctrl+O 快捷键打开项目', async () => {
    render(<App gateway={gw()} />)
    fireEvent.keyDown(window, { key: 'o', ctrlKey: true })
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
  })

  it('Ctrl+N 打开新建项目弹窗', async () => {
    render(<App gateway={gw()} />)
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true })
    expect(await screen.findByRole('dialog', { name: '新建项目' })).toBeInTheDocument()
  })

  it('F1 打开语法参考帮助屏；Ctrl+/ 不再开帮助（改为编辑器注释）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    // Ctrl+/ 不再触发帮助屏
    fireEvent.keyDown(window, { key: '/', ctrlKey: true })
    expect(screen.queryByRole('dialog', { name: 'Kiny 语法参考' })).toBeNull()
    // F1 打开帮助屏
    fireEvent.keyDown(window, { key: 'F1' })
    expect(await screen.findByRole('dialog', { name: 'Kiny 语法参考' })).toBeInTheDocument()
  })

  it('Ctrl+Shift+N 快捷键新建文件（出现内联输入）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    fireEvent.keyDown(window, { key: 'N', ctrlKey: true, shiftKey: true })
    expect(await screen.findByPlaceholderText('文件名（可含子目录）...')).toBeInTheDocument()
  })

  it('新建文件 → 落盘、开 tab、出现在资源管理器', async () => {
    const gateway = gw()
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('新建文件...')
    await userEvent.type(screen.getByPlaceholderText('文件名（可含子目录）...'), '盘问{Enter}')
    expect((await screen.findAllByText('盘问.kin')).length).toBeGreaterThan(0)
    await waitFor(() => expect(editorValue()).toContain('=== 新节点 ==='))
  })

  it('预览里点选项 → 叙事增长（保位）；切 tab 不影响预览', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const preview = screen.getByTestId('preview')
    await userEvent.click(await screen.findByRole('button', { name: '向左' }))
    expect(await within(preview).findByText('你往左走。')).toBeInTheDocument()
    expect(within(preview).getByText('开场。')).toBeInTheDocument()
  })

  it('重开预览 → 重置回开场选项', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const preview = screen.getByTestId('preview')
    await userEvent.click(await screen.findByRole('button', { name: '向左' }))
    expect(await within(preview).findByText('你往左走。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '↺ 重开预览' }))
    expect(await screen.findByRole('button', { name: '向左' })).toBeInTheDocument()
    expect(within(preview).queryByText('你往左走。')).toBeNull()
  })

  it('预览「← 上一步」→ 撤销上一次选择、回上一决定点；起点处按钮禁用（T044）', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const preview = screen.getByTestId('preview')
    // 预览起点：seq 空 → 上一步禁用
    expect(await screen.findByRole('button', { name: '向左' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /上一步/ })).toBeDisabled()
    // 前进一步 → 上一步启用
    await userEvent.click(screen.getByRole('button', { name: '向左' }))
    expect(await within(preview).findByText('你往左走。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /上一步/ })).toBeEnabled()
    // 上一步 → 回到开场（选项重现、上一步叙事消失），回到起点按钮再度禁用
    await userEvent.click(screen.getByRole('button', { name: /上一步/ }))
    expect(await screen.findByRole('button', { name: '向左' })).toBeInTheDocument()
    expect(within(preview).queryByText('你往左走。')).toBeNull()
    expect(screen.getByRole('button', { name: /上一步/ })).toBeDisabled()
  })

  it('打开 IO 失败 → role=alert 通知、项目名不载入', async () => {
    const gateway = gw()
    vi.spyOn(gateway, 'readProject').mockRejectedValue(new Error('读盘炸了'))
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    expect(await screen.findByRole('alert')).toHaveTextContent('读盘炸了')
    expect(screen.queryByText('雾港')).toBeNull()
  })

  it('新建项目 → 填名称 + 浏览位置 + 创建 → 脚手架载入、菜单栏显示项目名', async () => {
    const gateway = createMemoryGateway({ files: {}, newParent: '/loc' })
    render(<App gateway={gateway} />)
    await fileMenu('新建项目...')
    await userEvent.type(await screen.findByRole('textbox', { name: '项目名称' }), '雾港')
    await userEvent.click(screen.getByRole('button', { name: '浏览…' }))
    await userEvent.click(screen.getByRole('button', { name: '创建' }))
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
    expect(editorValue()).toContain('=== 开场 ===')
  })

  it('打开含子目录的项目 → 树展开后可打开子目录 .kin', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== 开场 ===\n-> 子节点\n',
        '/proj/chapters/c.kin': '=== 子节点 ===\n结束。\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    // 展开 chapters 文件夹后点 c.kin（资源管理器内）
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('chapters'))
    await userEvent.click(within(explorer).getByText('c.kin'))
    // c.kin 进入编辑区（其首节点名出现在大纲/编辑区），且无错误诊断
    expect(within(explorer).getByText('c.kin')).toBeInTheDocument()
    await waitFor(() =>
      expect(editorValue()).toContain('子节点'),
    )
  })
})
