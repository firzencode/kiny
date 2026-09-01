import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorView } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'

beforeEach(() => {
  localStorage.clear()
})

const MAIN = `=== 开场 ===
你站在码头边。
* [上船] -> 船舱
=== 船舱 ===
船舱里点着一盏灯。
-> END
`
const CH2 = `=== 码头夜 ===
码头的夜很静。
-> END
`

function gw(over: { confirmResult?: boolean } = {}) {
  return createMemoryGateway({
    pickedDir: '/proj',
    files: {
      '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
      '/proj/main.kin': MAIN,
      '/proj/第二章.kin': CH2,
    },
    confirmResult: over.confirmResult,
  })
}

async function openProject(gateway: ReturnType<typeof gw>) {
  render(<App gateway={gateway} />)
  await userEvent.click(screen.getByRole('button', { name: /打开项目/ }))
  await screen.findAllByText('雾港')
}

function pressSearchShortcut() {
  fireEvent.keyDown(window, { key: 'F', ctrlKey: true, shiftKey: true })
}

/** 输入搜索词并等防抖（300ms）后的结果落地（等结果行真的出现，不等文案消失）。 */
async function search(text: string, expected: number) {
  const input = screen.getByLabelText('搜索内容')
  fireEvent.change(input, { target: { value: text } })
  await waitFor(() => expect(document.querySelectorAll('.search-item')).toHaveLength(expected))
}

function cmView(): EditorView {
  const el = document.querySelector('.cm-editor') as HTMLElement | null
  const view = el && EditorView.findFromDOM(el)
  if (!view) throw new Error('未找到 EditorView')
  return view
}

describe('项目级搜索 —— 唤起与结果', () => {
  it('Ctrl+Shift+F 弹出搜索窗并聚焦搜索框；ESC 关掉', async () => {
    await openProject(gw())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    act(() => pressSearchShortcut())
    const input = await screen.findByLabelText('搜索内容')
    expect(document.activeElement).toBe(input)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', '在项目中搜索')
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('弹窗开着时其它全局快捷键不派发——在搜索框里打字不该把新建项目弹出来', async () => {
    await openProject(gw())
    act(() => pressSearchShortcut())
    await screen.findByLabelText('搜索内容')
    act(() => { fireEvent.keyDown(window, { key: 'n', ctrlKey: true }) })
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', '在项目中搜索')
  })

  it('编辑器里有单行选区时用它预填搜索框', async () => {
    await openProject(gw())
    const view = cmView()
    const at = view.state.doc.toString().indexOf('码头')
    await act(async () => { view.dispatch({ selection: EditorSelection.range(at, at + 2) }) })
    act(() => pressSearchShortcut())
    expect((await screen.findByLabelText('搜索内容') as HTMLInputElement).value).toBe('码头')
  })

  it('跨文件命中，点一条就跳到那个文件那一行并关掉弹窗', async () => {
    await openProject(gw())
    act(() => pressSearchShortcut())
    // main.kin 一处（「你站在码头边。」）、第二章 两处（节点名 + 正文）
    await search('码头', 3)
    const groups = [...document.querySelectorAll('.search-group-name')].map((n) => n.textContent)
    expect(groups).toEqual(['main.kin', '第二章.kin'])

    const second = [...document.querySelectorAll('.search-item')].find((li) =>
      li.closest('.search-group')!.querySelector('.search-group-name')!.textContent === '第二章.kin',
    )!
    await act(async () => { fireEvent.click(second.querySelector('.search-item-goto')!) })
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('码头的夜很静'))
    // 弹窗遮着编辑区，跳过去还留着它等于什么都没看见
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('未保存的改动也搜得到——搜的是编辑缓冲而非磁盘版', async () => {
    await openProject(gw())
    const view = cmView()
    await act(async () => {
      view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) })
      view.dispatch(view.state.replaceSelection('\n刚敲的灯塔一词\n'))
    })
    act(() => pressSearchShortcut())
    await search('灯塔', 1)
  })
})

describe('项目级搜索 —— 替换与撤销', () => {
  it('全部替换前弹原生确认并报出「N 个文件 M 处」', async () => {
    const gateway = gw()
    const spy = vi.spyOn(gateway, 'confirm')
    await openProject(gateway)
    act(() => pressSearchShortcut())
    await search('码头', 3)
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '旧港' } })
    await act(async () => { fireEvent.click(screen.getByText('全部替换')) })
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('2 个文件中替换 3 处'))
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('不写盘'))
  })

  it('确认框取消 → 一个字都不改', async () => {
    await openProject(gw({ confirmResult: false }))
    act(() => pressSearchShortcut())
    await search('码头', 3)
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '旧港' } })
    await act(async () => { fireEvent.click(screen.getByText('全部替换')) })
    expect(cmView().state.doc.toString()).toContain('你站在码头边')
    expect(screen.queryByTestId('bulk-banner')).not.toBeInTheDocument()
  })

  it('确认后缓冲改掉、出提示条，撤销能整体还原', async () => {
    await openProject(gw())
    const before = cmView().state.doc.toString()
    act(() => pressSearchShortcut())
    await search('码头', 3)
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '旧港' } })
    await act(async () => { fireEvent.click(screen.getByText('全部替换')) })

    await waitFor(() => expect(cmView().state.doc.toString()).toContain('你站在旧港边'))
    const banner = screen.getByTestId('bulk-banner')
    expect(banner).toHaveTextContent('已替换 3 处（2 个文件）')

    await act(async () => { fireEvent.click(screen.getByText('撤销')) })
    await waitFor(() => expect(cmView().state.doc.toString()).toBe(before))
  })

  it('单处替换只动那一处，正文里别处的同名文字不动', async () => {
    await openProject(gw())
    act(() => pressSearchShortcut())
    await search('码头', 3)
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '旧港' } })
    const first = document.querySelectorAll('.search-item-replace')[0]!
    await act(async () => { fireEvent.click(first) })
    // 替换是「还在弹窗里操作」，不该把窗关掉
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('你站在旧港边'))
    expect(screen.getByTestId('bulk-banner')).toHaveTextContent('已替换 1 处')
  })

  it('替换之后又手改了那个文件 → 撤销跳过它并如实报数', async () => {
    await openProject(gw())
    act(() => pressSearchShortcut())
    await search('码头', 3)
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '旧港' } })
    await act(async () => { fireEvent.click(screen.getByText('全部替换')) })
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('你站在旧港边'))

    // 作者在替换之后继续写 main.kin
    const view = cmView()
    await act(async () => {
      view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) })
      view.dispatch(view.state.replaceSelection('\n后来又写的一段\n'))
    })
    await act(async () => { fireEvent.click(screen.getByText('撤销')) })

    await waitFor(() => expect(screen.getByTestId('bulk-banner')).toHaveTextContent('1 个文件因之后有新改动，未还原'))
    // 那一段没被吃掉
    expect(cmView().state.doc.toString()).toContain('后来又写的一段')
  })
})

describe('项目级搜索 —— 连续替换不吃错偏移', () => {
  it('替换一处后立刻再替换同文件另一处，两处都对、正文没被截掉', async () => {
    await openProject(gw())
    act(() => pressSearchShortcut())
    await search('码头', 3)
    // 替换文本比原文长，第一处改完后同文件后续命中的列必然失效
    fireEvent.change(screen.getByLabelText('替换为'), { target: { value: '西北旧港口' } })

    // 第二章.kin 同文件两处（节点名 + 正文），连着点、不等防抖
    const inCh2 = () => [...document.querySelectorAll('.search-item')].filter((li) =>
      li.closest('.search-group')!.querySelector('.search-group-name')!.textContent === '第二章.kin',
    )
    await act(async () => { fireEvent.click(inCh2()[0]!.querySelector('.search-item-replace')!) })
    await act(async () => { fireEvent.click(inCh2()[0]!.querySelector('.search-item-replace')!) })

    // 两处都换完后，第二章里已不再有「码头」，结果列表里也就没它的行了——关掉弹窗从资源管理器打开
    await waitFor(() => expect(document.querySelectorAll('.search-item').length).toBe(1))
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await act(async () => { fireEvent.click(screen.getAllByText('第二章.kin')[0]!) })
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('西北旧港口'))
    const ch2 = cmView().state.doc.toString()
    expect(ch2).toBe('=== 西北旧港口夜 ===\n西北旧港口的夜很静。\n-> END\n')
  })
})
