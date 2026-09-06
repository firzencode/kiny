import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { resetAppTestEnvironment, editorValue, typeInEditor, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 多文件集成', () => {
  it('删除文件：确认通过 → 文件消失', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj', confirmResult: true,
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n', '/proj/extra.kin': '=== b ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('extra.kin'))
    await userEvent.click(screen.getByText('删除'))
    await waitFor(() => expect(within(explorer).queryByText('extra.kin')).not.toBeInTheDocument())
  })

  it('删除入口文件被拦截（通知）', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj', confirmResult: true,
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('main.kin'))
    await userEvent.click(screen.getByText('删除'))
    await screen.findByText('入口文件不可删除')
    expect(within(explorer).getByText('main.kin')).toBeInTheDocument()
  })

  it('删除文件：确认取消 → 文件保留', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj', confirmResult: false,
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n', '/proj/extra.kin': '=== b ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('extra.kin'))
    await userEvent.click(screen.getByText('删除'))
    // 取消后文件仍在
    expect(within(explorer).getByText('extra.kin')).toBeInTheDocument()
  })

  it('改名入口文件：自动写回 kiny.json entry', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('main.kin'))
    await userEvent.click(screen.getByText('重命名'))
    const input = screen.getByDisplayValue('main.kin')
    await userEvent.clear(input)
    await userEvent.type(input, 'start.kin')
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(async () => {
      const proj = await gateway.readProject('/proj')
      expect(proj.manifest.entry).toBe('start.kin')
    })
  })

  it('重命名失败 → 提示带动作前缀与具体报错信息', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n', '/proj/b.kin': '=== b ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('b.kin'))
    await userEvent.click(screen.getByText('重命名'))
    const input = screen.getByDisplayValue('b.kin')
    await userEvent.clear(input)
    await userEvent.type(input, 'main.kin') // 目标已存在
    fireEvent.keyDown(input, { key: 'Enter' })
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('重命名失败')
    expect(alert).toHaveTextContent('目标已存在')
  })

  it('错误提示可点 × 关闭，再次出错重新出现', async () => {
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: 'P', version: '1', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': '=== a ===\n-> END\n', '/proj/b.kin': '=== b ===\n-> END\n',
      },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = screen.getByRole('navigation', { name: '资源管理器' })
    const failRename = async () => {
      fireEvent.contextMenu(within(explorer).getByText('b.kin'))
      await userEvent.click(screen.getByText('重命名'))
      const input = screen.getByDisplayValue('b.kin')
      fireEvent.change(input, { target: { value: 'main.kin' } })
      await act(async () => {
        fireEvent.keyDown(input, { key: 'Enter' })
        await Promise.resolve()
      })
    }
    await failRename()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '关闭提示' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await failRename()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('关闭有改动的 tab → 弹确认框，选保存 → 写回并关闭 tab', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    expect(await screen.findByRole('dialog', { name: '关闭未保存的文件' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalledWith('/proj', 'main.kin', expect.any(String)))
    await waitFor(() => expect(screen.getByText('未打开文件')).toBeInTheDocument())
  })

  it('关闭有改动的 tab → 选不保存 → 关闭 tab 且不写回', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    await userEvent.click(await screen.findByRole('button', { name: '不保存' }))
    await waitFor(() => expect(screen.getByText('未打开文件')).toBeInTheDocument())
    expect(writeSpy).not.toHaveBeenCalled()
  })

  it('关闭有改动的 tab → 不保存 → 重新打开内容已回退到磁盘版本', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    const original = editorValue()
    await typeInEditor('ZZZ')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    await userEvent.click(await screen.findByRole('button', { name: '不保存' }))
    await waitFor(() => expect(screen.getByText('未打开文件')).toBeInTheDocument())
    // 重新打开 main.kin：内容应回到磁盘版本，未保存的 ZZZ 不在
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('main.kin'))
    await waitFor(() => expect(editorValue()).toBe(original))
    expect(editorValue()).not.toContain('ZZZ')
  })

  it('关闭有改动的 tab → 选取消 → tab 保留、改动仍在', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor('X')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    await userEvent.click(await screen.findByRole('button', { name: '取消' }))
    expect(editorValue()).toContain('X')
    expect(screen.getByText('● 未保存')).toBeInTheDocument()
  })

  it('关闭无改动的 tab → 不弹框直接关闭', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    await waitFor(() => expect(screen.getByText('未打开文件')).toBeInTheDocument())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('关闭非活动的脏 tab → 选保存 → 写回的是该 tab 的文件', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText('末.kin')) // 开并激活 末.kin
    await typeInEditor(' ')       // 改脏 末.kin
    const tabbar = screen.getByRole('tablist')
    await userEvent.click(within(tabbar).getByText('main.kin'))   // 切回 main.kin
    await userEvent.click(screen.getByRole('button', { name: '关闭 末.kin' }))
    await userEvent.click(await screen.findByRole('button', { name: '保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalledWith('/proj', '末.kin', expect.any(String)))
  })

  it('关 tab 选保存但写盘失败 → tab 不关 + 报错通知', async () => {
    const gateway = gw()
    vi.spyOn(gateway, 'writeFile').mockRejectedValue(new Error('磁盘炸了'))
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await userEvent.click(screen.getByRole('button', { name: '关闭 main.kin' }))
    await userEvent.click(await screen.findByRole('button', { name: '保存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('磁盘炸了')
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    expect(screen.getByText('● 未保存')).toBeInTheDocument()
  })
})
