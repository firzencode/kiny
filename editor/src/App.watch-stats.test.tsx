import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { resetAppTestEnvironment, editorValue, typeInEditor, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('外部变更同步（T-watch）', () => {
  // 起一个 /proj 项目（main.kin + other.kin，均为自足内容，不依赖跨文件跳转），
  // 注入 watchHook，供各用例经 gateway 方法改内存文件后 fire() 模拟外部信号。
  const WMAIN = `开场。
一段可编辑的正文。
-> END
`
  const WOTHER = `=== 其它 ===
这里是一段测试文本。
-> END
`
  function gwWatch(watchHook: { fire?: () => void }, extra: Record<string, string> = {}) {
    return createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': WMAIN,
        '/proj/other.kin': WOTHER,
        ...extra,
      },
      watchHook,
    })
  }

  async function openProject(gateway: ReturnType<typeof gwWatch>) {
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
  }

  // 先等监听器注册完成，再在 act 内发送信号；每个用例随后等待自己的最终可见结果。
  async function fireWatchSignal(watchHook: { fire?: () => void }) {
    await waitFor(() => expect(watchHook.fire).toBeDefined())
    act(() => { watchHook.fire!() })
  }

  it('外部改干净文件 → 编辑器内容静默刷新', async () => {
    const watchHook: { fire?: () => void } = {}
    const gateway = gwWatch(watchHook)
    await openProject(gateway)
    await waitFor(() => expect(editorValue()).toContain('一段可编辑的正文'))
    await gateway.writeFile('/proj', 'main.kin', '=== 新 ===\n新内容。\n-> END\n')
    await fireWatchSignal(watchHook)
    await waitFor(() => expect(editorValue()).toContain('=== 新 ==='))
    expect(screen.queryByTestId('sync-banner')).toBeNull()
  })

  it('外部改脏文件 → 冲突 banner 出现；「载入磁盘版本」换内容；「保留我的版本」收起并保脏', async () => {
    const watchHook: { fire?: () => void } = {}
    const gateway = gwWatch(watchHook)
    await openProject(gateway)
    await typeInEditor('我的未保存改动', true)
    await gateway.writeFile('/proj', 'main.kin', '=== 磁盘新版 ===\n外部改的内容。\n-> END\n')
    await fireWatchSignal(watchHook)
    const banner = await screen.findByRole('alert')
    expect(within(banner).getByText('此文件在磁盘上已被外部修改')).toBeInTheDocument()
    await userEvent.click(within(banner).getByRole('button', { name: '载入磁盘版本' }))
    await waitFor(() => expect(editorValue()).toContain('磁盘新版'))
    expect(screen.queryByTestId('sync-banner')).toBeNull()

    // 重做一轮冲突：再次弄脏 + 外部再改
    await typeInEditor('第二次未保存改动', true)
    await gateway.writeFile('/proj', 'main.kin', '=== 磁盘再改 ===\n再一次外部修改。\n-> END\n')
    await fireWatchSignal(watchHook)
    const banner2 = await screen.findByRole('alert')
    await userEvent.click(within(banner2).getByRole('button', { name: '保留我的版本' }))
    expect(screen.queryByTestId('sync-banner')).toBeNull()
    expect(editorValue()).toContain('第二次未保存改动')
    expect(document.querySelector('.tab-dirty')).not.toBeNull()
  })

  it('外部删除脏文件 → tab 保留 + 删除 banner；Ctrl+S 重建文件', async () => {
    const watchHook: { fire?: () => void } = {}
    const gateway = gwWatch(watchHook)
    await openProject(gateway)
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('other.kin'))
    await waitFor(() => expect(editorValue()).toContain('这里是一段测试文本'))
    await typeInEditor('未保存的改动', true)
    await gateway.deletePath('/proj', 'other.kin')
    await fireWatchSignal(watchHook)
    const banner = await screen.findByRole('alert')
    expect(within(banner).getByText('此文件已从磁盘删除——保存（Ctrl+S）可在原位置重建')).toBeInTheDocument()
    const tabs = screen.getByRole('tablist')
    expect(within(tabs).getByText('other.kin')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await waitFor(() => expect(screen.queryByTestId('sync-banner')).toBeNull())
    const explorerAfter = await screen.findByRole('navigation', { name: '资源管理器' })
    expect(within(explorerAfter).getByText('other.kin')).toBeInTheDocument()
  })

  it('外部删除干净文件 → tab 关闭、文件树移除', async () => {
    const watchHook: { fire?: () => void } = {}
    const gateway = gwWatch(watchHook)
    await openProject(gateway)
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('other.kin'))
    await waitFor(() => expect(editorValue()).toContain('这里是一段测试文本'))
    await gateway.deletePath('/proj', 'other.kin')
    await fireWatchSignal(watchHook)
    await waitFor(() => expect(screen.queryByText('other.kin')).toBeNull())
  })

  it('外部新增 .kin → 文件树出现新条目', async () => {
    const watchHook: { fire?: () => void } = {}
    const gateway = gwWatch(watchHook)
    await openProject(gateway)
    await gateway.writeFile('/proj', 'new.kin', '=== 新文件 ===\n刚新增的文件。\n-> END\n')
    await fireWatchSignal(watchHook)
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await waitFor(() => expect(within(explorer).getByText('new.kin')).toBeInTheDocument())
  })
})

describe('App 字数统计', () => {
  // 统计防抖 800ms 后才算，故等待放宽。
  const WAIT = { timeout: 3000 }

  it('状态栏常驻两档字数：打开项目后显示当前文件与全项目', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    // MAIN：开场。(3) + 向左(2) + 向右(2) + 你往左走。(5) = 12；末.kin：你往右走。(5)
    await waitFor(() => expect(within(bar).getByText(/当前文件 12 字/)).toBeInTheDocument(), WAIT)
    expect(within(bar).getByText(/全项目 17 字/)).toBeInTheDocument()
  })

  it('敲字后两档都跟着涨', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    await waitFor(() => expect(within(bar).getByText(/当前文件 12 字/)).toBeInTheDocument(), WAIT)
    await typeInEditor('新增四字', true)
    await waitFor(() => expect(within(bar).getByText(/当前文件 16 字/)).toBeInTheDocument(), WAIT)
    expect(within(bar).getByText(/全项目 21 字/)).toBeInTheDocument()
  })

  it('切到另一个文件时当前文件档跟着切，全项目档不变', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    await waitFor(() => expect(within(bar).getByText(/当前文件 12 字/)).toBeInTheDocument(), WAIT)
    await userEvent.click(await screen.findByText('末.kin'))
    await waitFor(() => expect(within(bar).getByText(/当前文件 5 字/)).toBeInTheDocument(), WAIT)
    expect(within(bar).getByText(/全项目 17 字/)).toBeInTheDocument()
  })

  it('文件语法不完整时当前文件档显示 —，其余文件照常计入全项目', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    await waitFor(() => expect(within(bar).getByText(/当前文件 12 字/)).toBeInTheDocument(), WAIT)
    await typeInEditor('\n插值敲到一半{', true)
    await waitFor(() => expect(within(bar).getByText(/当前文件 —/)).toBeInTheDocument(), WAIT)
    expect(within(bar).getByText(/全项目 5 字/)).toBeInTheDocument() // 只剩 末.kin
  })

  it('单文件项目解析不了时全项目档也显示 —，不是 0 字', async () => {
    // 「0 字」是在说「你一个字都没写」，而实情是「此刻数不出来」。新建项目就是单文件形态。
    const only = createMemoryGateway({
      pickedDir: '/solo',
      files: {
        '/solo/kiny.json': JSON.stringify({ name: '独苗', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/solo/main.kin': '正文四个字\n-> END\n',
      },
    })
    render(<App gateway={only} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    await waitFor(() => expect(within(bar).getByText(/全项目 5 字/)).toBeInTheDocument(), WAIT)
    await typeInEditor('\n插值敲到一半{', true)
    await waitFor(() => expect(within(bar).getByText(/全项目 —/)).toBeInTheDocument(), WAIT)
    expect(within(bar).getByText(/当前文件 —/)).toBeInTheDocument()
  })

  it('切到另一个项目时先清空再算，不会短暂显示上个项目的字数', async () => {
    const init = {
      pickedDir: '/A',
      files: {
        '/A/kiny.json': JSON.stringify({ name: '作品甲', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/A/main.kin': '甲项目正文十二个字整\n-> END\n',
        '/B/kiny.json': JSON.stringify({ name: '作品乙', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/B/main.kin': '只有六个字啦\n-> END\n',
      },
    }
    render(<App gateway={createMemoryGateway(init)} />)
    await fileMenu('打开项目...')
    const bar = await screen.findByRole('group', { name: '字数统计' })
    await waitFor(() => expect(within(bar).getByText(/当前文件 10 字/)).toBeInTheDocument(), WAIT)

    init.pickedDir = '/B'
    await fileMenu('打开项目...')
    // 关键在**中间态**：算出新项目之前不能继续挂着甲项目那 10 字。等新数字的过程中采样，
    // 断言过程中不曾出现过 10 字（waitFor 的首次回调是同步的，此刻若没清空必被采到；
    // 机器越慢旧值留得越久、越容易采到，故这个方向对时序单调，不会假红）。
    //
    // 采**全项目**档而不是当前文件档：`state.files` 的 key 是项目内**相对路径**，两个项目的
    // 入口都叫 `main.kin`，所以不清空时当前文件档会跨项目串档露出旧值——但那依赖两边同名。
    // 若日后有人把 fixture 改成不同文件名，当前文件档会变成 `—`、断言静默失效，而全项目档
    // 无论文件名是否撞车都会挂着旧值，是更结实的探针。
    const seen: string[] = []
    await waitFor(() => {
      seen.push(within(bar).getByText(/全项目/).textContent ?? '')
      expect(within(bar).getByText(/全项目 6 字/)).toBeInTheDocument()
    }, WAIT)
    expect(seen.some((t) => t.includes('10 字'))).toBe(false)
  })
})
