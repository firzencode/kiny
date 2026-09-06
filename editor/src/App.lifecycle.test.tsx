import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { SESSION_KEY } from './state/session'
import { resetAppTestEnvironment, typeInEditor, MAIN, END, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('项目设置弹窗（T036）', () => {
  it('打开「项目设置...」→ 弹窗以当前 manifest 填充', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('项目设置...')
    const dlg = await screen.findByRole('dialog', { name: '项目设置' })
    expect((within(dlg).getByLabelText('项目名称') as HTMLInputElement).value).toBe('雾港')
    expect((within(dlg).getByLabelText('启动入口') as HTMLSelectElement).value).toBe('main.kin')
    const opts = Array.from((within(dlg).getByLabelText('启动入口') as HTMLSelectElement).options).map((o) => o.value)
    expect(opts).toEqual(['main.kin', '末.kin'])
  })

  it('改启动入口保存 → writeManifest 写新 entry、manifestFile 不变、无 rename、弹窗关闭', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeManifest')
    const renameSpy = vi.spyOn(gateway, 'renamePath')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('项目设置...')
    await userEvent.selectOptions(await screen.findByLabelText('启动入口'), '末.kin')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalled())
    const [dir, manifest, manifestFile] = writeSpy.mock.calls[0]
    expect(dir).toBe('/proj')
    expect(manifest).toMatchObject({ name: '雾港', entry: '末.kin' })
    expect(manifestFile).toBe('kiny.json') // 旧 manifest 原位写回，不在打开时迁移
    expect(renameSpy).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '项目设置' })).toBeNull())
    // 改入口后预览重算：从 末.kin 起始渲染（bump runId 触发），不再停在 main.kin
    const preview = screen.getByTestId('preview')
    await waitFor(() => expect(within(preview).getByText('你往右走。')).toBeInTheDocument())
  })

  it('保存项目设置保留作品 id（它一旦被换掉，读者的存档全体失联）', async () => {
    const ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin', id: ID }),
        '/proj/main.kin': MAIN,
        '/proj/末.kin': END,
      },
    })
    const writeSpy = vi.spyOn(gateway, 'writeManifest')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('项目设置...')
    await userEvent.selectOptions(await screen.findByLabelText('启动入口'), '末.kin')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalled())
    expect(writeSpy.mock.calls[0][1]).toMatchObject({ entry: '末.kin', id: ID })
  })

  it('改项目名只原位写实际 manifestFile，不 rename；非法文件名字符完整保留在显示名', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/旧入口.kiw': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/末.kin': END,
      },
    })
    const writeSpy = vi.spyOn(gateway, 'writeManifest')
    const renameSpy = vi.spyOn(gateway, 'renamePath')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('项目设置...')
    const nameInput = await screen.findByLabelText('项目名称')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, '新/名')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalledWith('/proj', expect.objectContaining({ name: '新/名' }), '旧入口.kiw'))
    expect(renameSpy).not.toHaveBeenCalled()
    expect((await screen.findAllByText('新/名')).length).toBeGreaterThan(0)

    // 再保存一次：只看首次 write 无法证明 reducer 也保留了实际 manifestFile。
    await fileMenu('项目设置...')
    const reopenedNameInput = await screen.findByLabelText('项目名称')
    await userEvent.clear(reopenedNameInput)
    await userEvent.type(reopenedNameInput, '二次改名')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalledTimes(2))
    expect(writeSpy.mock.calls[1]).toEqual(['/proj', expect.objectContaining({ name: '二次改名' }), '旧入口.kiw'])
    expect(renameSpy).not.toHaveBeenCalled()
  })

  it('改项目名写入失败 → 保留草稿和旧内存态，显示底层原因且不 rename', async () => {
    const gateway = gw()
    vi.spyOn(gateway, 'writeManifest').mockRejectedValue(new Error('磁盘满'))
    const renameSpy = vi.spyOn(gateway, 'renamePath')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('项目设置...')
    const nameInput = await screen.findByLabelText('项目名称')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, '新名')
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByText('保存项目设置失败：磁盘满')
    expect((screen.getByLabelText('项目名称') as HTMLInputElement).value).toBe('新名')
    expect((await screen.findAllByText('雾港')).length).toBeGreaterThan(0)
    expect(renameSpy).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: '项目设置' })).toBeInTheDocument()
  })
})

describe('App 启动页 / 关闭项目（T034）', () => {
  beforeEach(() => { localStorage.clear() })

  it('冷启动无项目 → 顶层渲染启动页、无菜单栏、无 workbench', () => {
    render(<App gateway={gw()} />)
    expect(document.querySelector('.launch')).not.toBeNull()
    expect(screen.queryByRole('menuitem', { name: '文件' })).toBeNull()
    expect(document.querySelector('.workbench')).toBeNull()
  })

  it('启动页「打开项目」→ 进入 workbench、启动页消失', async () => {
    render(<App gateway={gw()} />)
    await userEvent.click(screen.getByRole('button', { name: /打开项目/ }))
    await screen.findAllByText('雾港')
    expect(document.querySelector('.workbench')).not.toBeNull()
    expect(document.querySelector('.launch')).toBeNull()
  })

  it('启动页列出最近项目并可点击打开', async () => {
    // 预置一条最近项目会话（指向 gw 的 /proj）
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      version: 1,
      projects: { '/proj': { openTabs: ['main.kin'], activeFile: 'main.kin', ts: 1, name: '雾港' } },
    }))
    render(<App gateway={gw()} />)
    // 启动页最近项目区显示该项目名 + 路径
    expect(screen.getByText('/proj')).toBeInTheDocument()
    await userEvent.click(screen.getByText('/proj'))
    await screen.findAllByText('雾港')
    expect(document.querySelector('.workbench')).not.toBeNull()
  })

  it('最近项目失效（目录读取失败）→ 提示 + 从列表移除', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      version: 1,
      projects: { '/gone': { openTabs: [], activeFile: null, ts: 1, name: '已失效' } },
    }))
    const gateway = gw()
    gateway.readProject = async () => { throw new Error('目录不存在') }
    render(<App gateway={gateway} />)
    expect(screen.getByText('/gone')).toBeInTheDocument()
    await userEvent.click(screen.getByText('/gone'))
    // 打开失败提示 + 该失效条目从启动页列表消失
    expect(await screen.findByRole('alert')).toHaveTextContent('打开项目失败')
    await waitFor(() => expect(screen.queryByText('/gone')).toBeNull())
  })

  it('启动页最近项目：点删除 → 确认 → 从列表与会话存储移除（不影响另一项）', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      version: 1,
      projects: {
        '/proj/a': { openTabs: [], activeFile: null, ts: 200, name: '雾港之夜' },
        '/proj/b': { openTabs: [], activeFile: null, ts: 100, name: '星辰彼端' },
      },
    }))
    render(<App gateway={gw()} />)
    // 启动页列出两项
    expect(await screen.findByText('雾港之夜')).toBeInTheDocument()
    expect(screen.getByText('星辰彼端')).toBeInTheDocument()
    // 点「雾港之夜」的删除键 → 弹确认框
    await userEvent.click(screen.getByRole('button', { name: '从最近项目移除 雾港之夜' }))
    expect(await screen.findByRole('dialog', { name: '从最近项目中移除' })).toBeInTheDocument()
    // 确认删除
    await userEvent.click(screen.getByRole('button', { name: '删除' }))
    // 列表只剩「星辰彼端」，会话存储也移除了 /proj/a
    await waitFor(() => expect(screen.queryByText('雾港之夜')).toBeNull())
    expect(screen.getByText('星辰彼端')).toBeInTheDocument()
    const store = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}')
    expect(store.projects['/proj/a']).toBeUndefined()
    expect(store.projects['/proj/b']).toBeDefined()
  })

  it('启动页按 Ctrl+, 不武装设置弹窗（进项目后不意外弹出）', async () => {
    render(<App gateway={gw()} />)
    fireEvent.keyDown(window, { key: ',', ctrlKey: true }) // 启动页，无 workbench
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    // 进入项目后不应残留、弹出设置弹窗
    expect(screen.queryByRole('dialog', { name: '设置' })).toBeNull()
  })

  it('打开项目 → 窗口放大到 workbench 尺寸（1440×900）', async () => {
    const gateway = gw()
    const spy = vi.spyOn(gateway, 'setWindowSize')
    render(<App gateway={gateway} />)
    await userEvent.click(screen.getByRole('button', { name: /打开项目/ }))
    await screen.findAllByText('雾港')
    expect(spy).toHaveBeenCalledWith(1440, 900)
  })

  it('关闭项目 → 窗口缩回启动页尺寸（880×620）', async () => {
    const gateway = gw()
    const spy = vi.spyOn(gateway, 'setWindowSize')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    spy.mockClear()
    await fileMenu('关闭项目')
    await waitFor(() => expect(document.querySelector('.launch')).not.toBeNull())
    expect(spy).toHaveBeenCalledWith(880, 620)
  })

  it('冷启动（无项目）不触发窗口尺寸调整', async () => {
    const gateway = gw()
    const spy = vi.spyOn(gateway, 'setWindowSize')
    render(<App gateway={gateway} />)
    // 停在启动页、未开项目 → 不应调窗（已是启动页默认尺寸）
    expect(document.querySelector('.launch')).not.toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })

  it('进项目优先用记忆的 workbench 尺寸（曾手动调整过）', async () => {
    localStorage.setItem('kiny-editor-window', JSON.stringify({ width: 1600, height: 1000 }))
    const gateway = gw()
    const spy = vi.spyOn(gateway, 'setWindowSize')
    render(<App gateway={gateway} />)
    await userEvent.click(screen.getByRole('button', { name: /打开项目/ }))
    await screen.findAllByText('雾港')
    // 用记忆尺寸而非默认 1440×900
    expect(spy).toHaveBeenCalledWith(1600, 1000)
  })

  function gwResize(hook: { fire?: (w: number, h: number) => void }) {
    return createMemoryGateway({
      pickedDir: '/proj',
      files: { '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }), '/proj/main.kin': MAIN, '/proj/末.kin': END },
      resizeHook: hook,
    })
  }

  it('workbench 态手动调整窗口 → 记忆该尺寸', async () => {
    const hook: { fire?: (w: number, h: number) => void } = {}
    render(<App gateway={gwResize(hook)} />)
    await waitFor(() => expect(hook.fire).toBeDefined())
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    act(() => hook.fire!(1600, 1000))
    expect(JSON.parse(localStorage.getItem('kiny-editor-window')!)).toEqual({ width: 1600, height: 1000 })
  })

  it('启动页尺寸变化不记忆（无项目时 resize 不落库）', async () => {
    const hook: { fire?: (w: number, h: number) => void } = {}
    render(<App gateway={gwResize(hook)} />)
    await waitFor(() => expect(hook.fire).toBeDefined())
    // 停在启动页（projectDir null）时 resize
    act(() => hook.fire!(1000, 700))
    expect(localStorage.getItem('kiny-editor-window')).toBeNull()
  })

  it('关闭项目（干净）→ 回到启动页', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('关闭项目')
    await waitFor(() => expect(document.querySelector('.launch')).not.toBeNull())
    expect(document.querySelector('.workbench')).toBeNull()
  })

  it('关闭项目（有脏）→ 弹守卫；不保存并关闭 → 回启动页', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor('x') // 弄脏入口
    await fileMenu('关闭项目')
    // 守卫弹出（关闭项目标题）
    expect(await screen.findByRole('dialog', { name: '关闭项目' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '不保存并关闭' }))
    await waitFor(() => expect(document.querySelector('.launch')).not.toBeNull())
  })
})
