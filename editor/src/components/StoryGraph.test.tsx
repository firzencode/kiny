import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StrictMode } from 'react'
import { render, screen, fireEvent, createEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// jsdom 的 PointerEvent 不透传 clientX/clientY/buttons，需手动注入到原生事件上，
// React 合成事件才能从 nativeEvent 读到这些值（否则 e.clientX 为 undefined → 平移算成 NaN）。
function firePointer(
  type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel',
  el: Element,
  props: { clientX?: number; clientY?: number; buttons?: number; button?: number },
) {
  const ev = createEvent[type](el)
  for (const [k, v] of Object.entries({ pointerId: 1, button: 0, ...props })) Object.defineProperty(ev, k, { get: () => v })
  fireEvent(el, ev)
}
import { parse, analyze } from '@kiny/engine'
import type { ProjectFile, ValidatedProgram } from '@kiny/engine'
import { StoryGraph } from './StoryGraph'

function programOf(sources: Record<string, string>): ValidatedProgram {
  const files: ProjectFile[] = Object.entries(sources).map(([path, src]) => parse(src, path))
  const { program } = analyze(files)
  if (!program) throw new Error('fixture 应无校验错误')
  return program
}

const STORY = {
  'main.kin': ['开场白。', '-> 甲', '=== 甲 ===', '* [去乙] -> 乙', '=== 乙 ===', '-> END'].join('\n'),
}

beforeEach(() => localStorage.clear())

function nodeBox(container: HTMLElement, id = '甲') {
  return container.querySelector(`[data-node-id="${id}"] .graph-node-box`)!
}

function position(el: Element) {
  return { x: Number(el.getAttribute('x')), y: Number(el.getAttribute('y')) }
}

function drag(container: HTMLElement, dx: number, dy: number, id = '甲') {
  const box = nodeBox(container, id)
  firePointer('pointerDown', box, { clientX: 100, clientY: 100, buttons: 1 })
  firePointer('pointerMove', box, { clientX: 100 + dx, clientY: 100 + dy, buttons: 1 })
  firePointer('pointerUp', box, { clientX: 100 + dx, clientY: 100 + dy, buttons: 0 })
}

describe('StoryGraph', () => {
  it('program 为 null → 占位提示', () => {
    render(<StoryGraph program={null} activeLine={1} onJump={() => {}} />)
    expect(screen.getByText(/修复错误后显示/)).toBeInTheDocument()
  })

  it('渲染各 knot 节点标题与 END 终端', () => {
    const program = programOf(STORY)
    render(<StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={() => {}} />)
    expect(screen.getByText('甲')).toBeInTheDocument()
    expect(screen.getByText('乙')).toBeInTheDocument()
    expect(screen.getByText('END')).toBeInTheDocument()
    expect(screen.getByText('（开场）')).toBeInTheDocument()
  })

  it('点击节点 → onJump(file, line)', async () => {
    const program = programOf(STORY)
    const onJump = vi.fn()
    render(<StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={onJump} />)
    await userEvent.click(screen.getByText('甲'))
    expect(onJump).toHaveBeenCalledWith('main.kin', 3) // 甲 在第 3 行
  })

  it('点击 stitch 子节点 → onJump 到子节点行', async () => {
    const program = programOf({
      'main.kin': ['-> 甲', '=== 甲 ===', '正文。', '= 子', '子正文。', '-> END'].join('\n'),
    })
    const onJump = vi.fn()
    render(<StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={onJump} />)
    await userEvent.click(screen.getByText('子'))
    expect(onJump).toHaveBeenCalledWith('main.kin', 4) // 子 在第 4 行
  })

  it('入口节点带 entry 标记', () => {
    const program = programOf(STORY)
    const { container } = render(
      <StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={() => {}} />,
    )
    // 入口 = 开场 knot
    const entry = container.querySelector('.graph-node.entry')
    expect(entry).toBeTruthy()
    expect(entry!.classList.contains('opening')).toBe(true)
  })

  it('activeLine 落入某 knot → 该节点高亮', () => {
    const program = programOf(STORY)
    const { container } = render(
      <StoryGraph program={program} entryPath="main.kin" activeFile="main.kin" activeLine={4} onJump={() => {}} />,
    )
    // 第 4 行属 knot 甲（3 行起），乙 在 5 行 → 高亮甲
    const jia = container.querySelector('[data-node-id="甲"]')
    expect(jia!.classList.contains('active')).toBe(true)
    const yi = container.querySelector('[data-node-id="乙"]')
    expect(yi!.classList.contains('active')).toBe(false)
  })

  it('丢失 pointerup 后无按键移动不再平移（拖拽跟随回归）', () => {
    const program = programOf(STORY)
    const { container } = render(
      <StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={() => {}} />,
    )
    const svg = container.querySelector('.graph-svg')!
    const panGroup = container.querySelector('g[transform]')!

    // 背景按下并拖动（按住主键）→ 平移生效。
    firePointer('pointerDown', svg, { clientX: 100, clientY: 100, buttons: 1 })
    firePointer('pointerMove', svg, { clientX: 140, clientY: 120, buttons: 1 })
    // 默认 view {tx:24,ty:24}，位移 (+40,+20) → {tx:64,ty:44}
    expect(panGroup.getAttribute('transform')).toBe('translate(64 44) scale(1)')

    // 模拟丢失 pointerup：不发 up，直接来一个无按键的移动（普通 hover）→ 不应再平移。
    firePointer('pointerMove', svg, { clientX: 260, clientY: 260, buttons: 0 })
    expect(panGroup.getAttribute('transform')).toBe('translate(64 44) scale(1)')
  })

  it('缩放/适配工具条按钮存在', () => {
    const program = programOf(STORY)
    render(<StoryGraph program={program} entryPath="main.kin" activeLine={1} onJump={() => {}} />)
    expect(screen.getByLabelText('放大')).toBeInTheDocument()
    expect(screen.getByLabelText('缩小')).toBeInTheDocument()
    expect(screen.getByLabelText('适配画布')).toBeInTheDocument()
  })

  it('保留背景中键拖动平移', () => {
    const { container } = render(<StoryGraph program={programOf(STORY)} activeLine={1} onJump={vi.fn()} />)
    const svg = container.querySelector('.graph-svg')!
    firePointer('pointerDown', svg, { clientX: 100, clientY: 100, button: 1, buttons: 4 })
    firePointer('pointerMove', svg, { clientX: 130, clientY: 120, buttons: 4 })
    expect(container.querySelector('g[transform]')).toHaveAttribute('transform', 'translate(54 44) scale(1)')
  })

  it('缩放后拖节点按世界坐标移动，子节点和连线跟随，画布不平移', () => {
    const program = programOf({
      'main.kin': '-> 甲\n=== 甲 ===\n= 子\n-> 乙\n=== 乙 ===\n-> END',
    })
    const onJump = vi.fn()
    const { container } = render(<StoryGraph program={program} activeLine={1} onJump={onJump} />)
    fireEvent.click(screen.getByLabelText('放大')) // 1.2 倍
    const before = position(nodeBox(container))
    const sub = container.querySelector('.graph-stitch-box')!
    const subBefore = position(sub)
    const edge = container.querySelector('.graph-edge')!
    const edgeBefore = edge.getAttribute('d')
    const transform = container.querySelector('g[transform]')!.getAttribute('transform')

    drag(container, 60, 24)

    expect(position(nodeBox(container))).toEqual({ x: before.x + 50, y: before.y + 20 })
    expect(position(sub)).toEqual({ x: subBefore.x + 50, y: subBefore.y + 20 })
    expect(edge.getAttribute('d')).not.toBe(edgeBefore)
    expect(container.querySelector('g[transform]')).toHaveAttribute('transform', transform)
    fireEvent.click(nodeBox(container)) // 浏览器在 pointerup 后补发的 click
    expect(onJump).not.toHaveBeenCalled()
    firePointer('pointerDown', nodeBox(container), { clientX: 100, clientY: 100, buttons: 1 })
    firePointer('pointerUp', nodeBox(container), { buttons: 0 })
    fireEvent.click(nodeBox(container))
    expect(onJump).toHaveBeenCalledWith('main.kin', 2)
  })

  it('单击时的轻微抖动仍跳转 stitch，真正拖动 stitch 则移动整张卡片', () => {
    const program = programOf({ 'main.kin': '-> 甲\n=== 甲 ===\n= 子\n-> END' })
    const onJump = vi.fn()
    const { container } = render(<StoryGraph program={program} activeLine={1} onJump={onJump} />)
    const sub = container.querySelector('.graph-stitch-box')!
    const before = position(nodeBox(container))
    firePointer('pointerDown', sub, { clientX: 100, clientY: 100, buttons: 1 })
    firePointer('pointerMove', sub, { clientX: 101, clientY: 101, buttons: 1 })
    firePointer('pointerUp', sub, { buttons: 0 })
    fireEvent.click(sub)
    expect(onJump).toHaveBeenCalledWith('main.kin', 3)
    expect(position(nodeBox(container))).toEqual(before)
    onJump.mockClear()
    firePointer('pointerDown', sub, { clientX: 100, clientY: 100, buttons: 1 })
    firePointer('pointerMove', sub, { clientX: 130, clientY: 120, buttons: 1 })
    firePointer('pointerUp', sub, { buttons: 0 })
    fireEvent.click(sub)
    expect(position(nodeBox(container))).toEqual({ x: before.x + 30, y: before.y + 20 })
    expect(onJump).not.toHaveBeenCalled()
  })

  it('布局按项目保存：组件重挂载、校验暂时失败、正文编辑和新增节点不丢手动坐标', () => {
    const program = programOf(STORY)
    const props = { program, projectDir: '/a', activeLine: 1, onJump: vi.fn() }
    const first = render(<StrictMode><StoryGraph {...props} /></StrictMode>)
    drag(first.container, -400, 70)
    const saved = position(nodeBox(first.container))
    first.unmount()
    const next = render(<StrictMode><StoryGraph {...props} /></StrictMode>)
    expect(position(nodeBox(next.container))).toEqual(saved)
    next.rerender(<StoryGraph {...props} projectDir="/b" />)
    expect(position(nodeBox(next.container))).not.toEqual(saved)
    next.rerender(<StoryGraph {...props} program={null} />)
    next.rerender(<StoryGraph {...props} program={programOf({
      'main.kin': STORY['main.kin'] + '\n=== 丙 ===\n新增正文。\n-> END',
    })} />)
    expect(position(nodeBox(next.container))).toEqual(saved)
    expect(screen.getByText('丙')).toBeInTheDocument()
  })

  it('重置须确认：打开弹窗、取消、Esc、点遮罩均保留排布，确认才清除且重开后仍为自动布局', async () => {
    const props = { program: programOf(STORY), projectDir: '/a', activeLine: 1, onJump: vi.fn() }
    const first = render(<StoryGraph {...props} />)
    const initial = position(nodeBox(first.container))
    drag(first.container, 80, 90)
    const saved = position(nodeBox(first.container))
    const open = async () => {
      await userEvent.click(screen.getByRole('button', { name: '重置布局' }))
      const dialog = screen.getByRole('dialog', { name: '重置结构图布局' })
      expect(position(nodeBox(first.container))).toEqual(saved)
      expect(within(dialog).getByRole('button', { name: '取消' })).toHaveFocus()
      return dialog
    }
    await open()
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await open()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const scrim = (await open()).parentElement!
    fireEvent.click(scrim)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const dialog = await open()
    await userEvent.click(within(dialog).getByRole('button', { name: '确认重置' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(position(nodeBox(first.container))).toEqual(initial)
    first.unmount()
    const reopened = render(<StoryGraph {...props} />)
    expect(position(nodeBox(reopened.container))).toEqual(initial)
  })

  it.each(['pointerCancel', 'pointerUp', 'lost'] as const)('%s 后普通移动不再拖节点，已移动位置保留', (end) => {
    const { container } = render(<StoryGraph program={programOf(STORY)} activeLine={1} onJump={vi.fn()} />)
    const box = nodeBox(container)
    firePointer('pointerDown', box, { clientX: 100, clientY: 100, buttons: 1 })
    firePointer('pointerMove', box, { clientX: 130, clientY: 140, buttons: 1 })
    if (end !== 'lost') firePointer(end, box, { buttons: 0 })
    firePointer('pointerMove', box, { clientX: 250, clientY: 250, buttons: 0 })
    const after = position(nodeBox(container))
    expect(after.y).toBe(40)
    firePointer('pointerMove', box, { clientX: 300, clientY: 300, buttons: 1 })
    expect(position(nodeBox(container))).toEqual(after)
  })

  it('负坐标排布仍可适配到画布内，适配不改变手动坐标', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
    try {
      const { container } = render(<StoryGraph program={programOf(STORY)} activeLine={1} onJump={vi.fn()} />)
      drag(container, -500, -180)
      const moved = position(nodeBox(container))
      expect(moved.x).toBeLessThan(0)
      expect(moved.y).toBeLessThan(0)
      fireEvent.click(screen.getByLabelText('适配画布'))
      expect(position(nodeBox(container))).toEqual(moved)
      const transform = container.querySelector('g[transform]')!.getAttribute('transform')!
      const [, tx, ty, scale] = /translate\(([^ ]+) ([^)]+)\) scale\(([^)]+)\)/.exec(transform)!.map(Number)
      for (const box of container.querySelectorAll('.graph-node-box')) {
        const { x, y } = position(box)
        expect(x * scale + tx).toBeGreaterThanOrEqual(23)
        expect(y * scale + ty).toBeGreaterThanOrEqual(23)
        expect((x + Number(box.getAttribute('width'))) * scale + tx).toBeLessThanOrEqual(777)
        expect((y + Number(box.getAttribute('height'))) * scale + ty).toBeLessThanOrEqual(477)
      }
    } finally {
      width.mockRestore()
      height.mockRestore()
    }
  })
})
