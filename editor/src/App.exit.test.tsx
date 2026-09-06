import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { resetAppTestEnvironment, typeInEditor, gw, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 多文件集成', () => {
  it('菜单退出 + 有未保存 → 弹退出确认框', async () => {
    render(<App gateway={gw()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await fileMenu('退出')
    expect(await screen.findByRole('dialog', { name: '退出 Kiny Editor' })).toBeInTheDocument()
  })

  it('退出 → 全部保存 → 写回所有脏文件并关窗口', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    const closeSpy = vi.spyOn(gateway, 'closeWindow')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await fileMenu('退出')
    await userEvent.click(await screen.findByRole('button', { name: '全部保存' }))
    await waitFor(() => expect(writeSpy).toHaveBeenCalled())
    await waitFor(() => expect(closeSpy).toHaveBeenCalled())
  })

  it('退出 → 不保存并退出 → 关窗口且不写回', async () => {
    const gateway = gw()
    const writeSpy = vi.spyOn(gateway, 'writeFile')
    const closeSpy = vi.spyOn(gateway, 'closeWindow')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await fileMenu('退出')
    await userEvent.click(await screen.findByRole('button', { name: '不保存并退出' }))
    await waitFor(() => expect(closeSpy).toHaveBeenCalled())
    expect(writeSpy).not.toHaveBeenCalled()
  })

  it('退出 → 取消 → 不关窗口、对话框消失', async () => {
    const gateway = gw()
    const closeSpy = vi.spyOn(gateway, 'closeWindow')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await fileMenu('退出')
    await userEvent.click(await screen.findByRole('button', { name: '取消' }))
    expect(closeSpy).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('无未保存退出 → 不弹框直接关窗口', async () => {
    const gateway = gw()
    const closeSpy = vi.spyOn(gateway, 'closeWindow')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('退出')
    await waitFor(() => expect(closeSpy).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('退出 → 全部保存失败 → 不关窗口 + 报错', async () => {
    const gateway = gw()
    vi.spyOn(gateway, 'writeFile').mockRejectedValue(new Error('磁盘炸了'))
    const closeSpy = vi.spyOn(gateway, 'closeWindow')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await typeInEditor(' ')
    await fileMenu('退出')
    await userEvent.click(await screen.findByRole('button', { name: '全部保存' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('磁盘炸了')
    expect(closeSpy).not.toHaveBeenCalled()
  })

  it('关窗口失败 → 报错通知，不静默吞（回归：缺权限等导致 destroy 抛错）', async () => {
    const gateway = gw()
    vi.spyOn(gateway, 'closeWindow').mockRejectedValue(new Error('窗口关闭被拒'))
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('雾港')
    await fileMenu('退出') // 无脏：直接 doExit → closeWindow 抛错
    expect(await screen.findByRole('alert')).toHaveTextContent('窗口关闭被拒')
  })
})
