import { vi } from 'vitest'
import { screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EditorView } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'
import { createMemoryGateway } from '../files/memoryGateway'

// 编辑区已是 CodeMirror 6（contenteditable，非 textarea）。这些 helper 经内部 EditorView
// 读文档 / 模拟用户编辑（dispatch 事务，走 updateListener→onChange→React，等价真实输入）。
export function cmView(): EditorView {
  const el = document.querySelector('.cm-editor') as HTMLElement | null
  const view = el && EditorView.findFromDOM(el)
  if (!view) throw new Error('未找到 EditorView')
  return view
}

export function editorValue(): string {
  return cmView().state.doc.toString()
}

export async function typeInEditor(text: string, atEnd = false) {
  const view = cmView()
  await act(async () => {
    if (atEnd) view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length) })
    view.dispatch(view.state.replaceSelection(text))
  })
}

export function resetAppTestEnvironment() {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
  localStorage.clear() // 隔离会话持久化，避免跨测试污染
}

export const MAIN = `开场。
* [向左] -> 左
* [向右] -> 右
=== 左 ===
你往左走。
-> END
`

export const END = `=== 右 ===
你往右走。
-> END
`

export function gw(files: Record<string, string> = { '/proj/main.kin': MAIN, '/proj/末.kin': END }) {
  return createMemoryGateway({
    pickedDir: '/proj',
    files: { '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }), ...files },
  })
}

export function gwExport(over: { saveKipPath?: string | null; exportSink?: { dest: string; files: string[] }[]; confirmResult?: boolean } = {}) {
  return createMemoryGateway({
    pickedDir: '/proj',
    files: { '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }), '/proj/main.kin': MAIN, '/proj/末.kin': END },
    saveKipPath: 'saveKipPath' in over ? over.saveKipPath : '/out/雾港.kip',
    exportSink: over.exportSink,
    confirmResult: over.confirmResult,
  })
}

export function gwExportWeb(over: { webpageDir?: string | null; webpageSink?: { dest: string; projectData: string; files: string[] }[]; confirmResult?: boolean } = {}) {
  return createMemoryGateway({
    pickedDir: '/proj',
    files: { '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }), '/proj/main.kin': MAIN, '/proj/末.kin': END },
    webpageDir: 'webpageDir' in over ? over.webpageDir : '/out',
    webpageSink: over.webpageSink,
    confirmResult: over.confirmResult,
  })
}

// 经菜单「文件 → <item>」点击。
// 冷启动（无项目）时顶层是启动页、无菜单栏：新建 / 打开项目改走启动页按钮。
export async function fileMenu(item: string) {
  if (!screen.queryByRole('menuitem', { name: '文件' })) {
    if (item === '打开项目...') { await userEvent.click(screen.getByRole('button', { name: /打开项目/ })); return }
    if (item === '新建项目...') { await userEvent.click(screen.getByRole('button', { name: /新建项目/ })); return }
  }
  await userEvent.click(screen.getByRole('menuitem', { name: '文件' }))
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}
