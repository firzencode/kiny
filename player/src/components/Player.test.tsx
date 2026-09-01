import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Player } from './Player'
import type { PlayState } from '../driver/storyDriver'
import { emptyHost } from '../host/commands'

beforeEach(() => {
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
  window.HTMLMediaElement.prototype.pause = vi.fn()
})

const atChoice: PlayState = {
  log: [{ kind: 'narration', spans: [{ text: '开场白。' }] }],
  host: emptyHost,
  choices: [{ spans: [{ text: '去左边' }], index: 0 }, { spans: [{ text: '去右边' }], index: 1 }],
  input: null,
  ended: false,
  error: null,
}

describe('Player（受控）', () => {
  it('渲染叙事流与选项；点选项以位置回调 onChoose', async () => {
    const onChoose = vi.fn()
    render(<Player state={atChoice} onChoose={onChoose} />)
    expect(screen.getByText('开场白。')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '去右边' }))
    expect(onChoose).toHaveBeenCalledWith(1)
  })

  it('结束态显示结束标记、不渲染选项', () => {
    const ended: PlayState = {
      log: [{ kind: 'narration', spans: [{ text: '你往左走。' }] }, { kind: 'end' }],
      host: emptyHost, choices: [], input: null, ended: true, error: null,
    }
    const onChoose = vi.fn()
    render(<Player state={ended} onChoose={onChoose} />)
    expect(screen.getByText('—— 故事结束 ——')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /去/ })).toBeNull()
  })

  it('运行期错误时显示错误行、不渲染选项', () => {
    const errored: PlayState = {
      log: [], host: emptyHost, choices: [], input: null,
      ended: false, error: { message: '炸了', file: 'main.kin', line: 3 },
    }
    render(<Player state={errored} onChoose={vi.fn()} />)
    expect(screen.getByText(/运行期错误/)).toBeInTheDocument()
    expect(screen.getByText(/炸了/)).toBeInTheDocument()
  })

  it('输入框态：渲染输入框（非选项），提交文本以内容回调 onSubmitInput', async () => {
    const atInput: PlayState = {
      log: [{ kind: 'narration', spans: [{ text: '你叫什么？' }] }],
      host: emptyHost, choices: [], input: { placeholder: '请输入你的名字' }, ended: false, error: null,
    }
    const onSubmitInput = vi.fn()
    render(<Player state={atInput} onChoose={vi.fn()} onSubmitInput={onSubmitInput} />)
    const field = screen.getByPlaceholderText('请输入你的名字')
    await userEvent.type(field, 'Bob{Enter}')
    expect(onSubmitInput).toHaveBeenCalledWith('Bob')
  })

  it('输入框态：缺 onSubmitInput 时输入框禁用（如 editor 预览）', () => {
    const atInput: PlayState = {
      log: [], host: emptyHost, choices: [], input: { placeholder: '名字' }, ended: false, error: null,
    }
    render(<Player state={atInput} onChoose={vi.fn()} />)
    expect(screen.getByPlaceholderText('名字')).toBeDisabled()
    expect(screen.getByRole('button', { name: '确定' })).toBeDisabled()
  })
})

/**
 * manual 下的「下面还有」提示箭头。
 *
 * ⚠ jsdom 不做布局：`scrollHeight` / `clientHeight` 恒为 0，箭头**永远不会**自己出现。
 * 故这里给容器**显式注入几何**，验的是「拿到这组数字后组件怎么接线」——判据本身（阈值、
 * 边界）由 `host/scroll.test.ts` 直接喂数字钉死，真实布局下的表现由 e2e（Playwright）验。
 * 三层各管一段，别把这里当成「箭头在真浏览器里能出来」的证据。
 */
function stubGeometry(el: HTMLElement, m: { scrollTop: number; clientHeight: number; scrollHeight: number }) {
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: m.clientHeight })
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: m.scrollHeight })
  Object.defineProperty(el, 'scrollTop', { configurable: true, writable: true, value: m.scrollTop })
}

describe('Player 的滚动提示箭头', () => {
  const manual: PlayState = { ...atChoice, host: { ...emptyHost, scrollMode: 'manual' } }

  it('manual + 下方还有内容 → 出可点的箭头按钮', () => {
    const { container, rerender } = render(<Player state={manual} onChoose={vi.fn()} />)
    stubGeometry(container.querySelector<HTMLElement>('.player-content')!, {
      scrollTop: 0, clientHeight: 600, scrollHeight: 2000,
    })
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} />)
    expect(screen.getByRole('button', { name: '滚动到最新内容' })).toBeInTheDocument()
  })

  it('auto（默认）下不出箭头——视角本来就跟着走', () => {
    const { container, rerender } = render(<Player state={atChoice} onChoose={vi.fn()} />)
    stubGeometry(container.querySelector<HTMLElement>('.player-content')!, {
      scrollTop: 0, clientHeight: 600, scrollHeight: 2000,
    })
    rerender(<Player state={{ ...atChoice }} onChoose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '滚动到最新内容' })).toBeNull()
  })

  it('manual 但已到底 → 不出箭头', () => {
    const { container, rerender } = render(<Player state={manual} onChoose={vi.fn()} />)
    stubGeometry(container.querySelector<HTMLElement>('.player-content')!, {
      scrollTop: 1400, clientHeight: 600, scrollHeight: 2000,
    })
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '滚动到最新内容' })).toBeNull()
  })

  it('line 模式下 manual 不生效，故箭头不出（两个三角不会同时在场）', () => {
    const lineManual: PlayState = { ...atChoice, host: { ...emptyHost, stepMode: 'line', scrollMode: 'manual' } }
    const { container, rerender } = render(<Player state={lineManual} onChoose={vi.fn()} />)
    stubGeometry(container.querySelector<HTMLElement>('.player-content')!, {
      scrollTop: 0, clientHeight: 600, scrollHeight: 2000,
    })
    rerender(<Player state={{ ...lineManual }} onChoose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '滚动到最新内容' })).toBeNull()
  })

  it('句中点击档 <pause> 等读者点击时让位给推进三角——两个几乎一样的三角不并排出现', () => {
    // 「line 下 manual 不生效，所以两个三角天然互斥」是**错的**：句中点击档 <pause> 在 flow 下
    // 同样亮推进三角，而那正是 manual 生效的场景。此刻读者本就被要求点击，推进优先。
    const { container, rerender } = render(
      <Player state={manual} onChoose={vi.fn()} reveal={{ speed: 80, fade: 0, awaitingClick: true }} />,
    )
    stubGeometry(container.querySelector<HTMLElement>('.player-content')!, {
      scrollTop: 0, clientHeight: 600, scrollHeight: 2000,
    })
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} reveal={{ speed: 80, fade: 0, awaitingClick: true }} />)
    expect(container.querySelector('.advance-indicator')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '滚动到最新内容' })).toBeNull()

    // 停顿续上（不再等点击）→ 箭头回来。
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} reveal={{ speed: 80, fade: 0, awaitingClick: false }} />)
    expect(screen.getByRole('button', { name: '滚动到最新内容' })).toBeInTheDocument()
  })

  it('点箭头滚到底，且不连带触发正文点击（否则会白跳过一次打字 / 推进）', async () => {
    const onContentClick = vi.fn()
    const { container, rerender } = render(
      <Player state={manual} onChoose={vi.fn()} onContentClick={onContentClick} />,
    )
    const content = container.querySelector<HTMLElement>('.player-content')!
    stubGeometry(content, { scrollTop: 0, clientHeight: 600, scrollHeight: 2000 })
    const scrollTo = vi.fn()
    content.scrollTo = scrollTo as unknown as HTMLElement['scrollTo']
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} onContentClick={onContentClick} />)

    await userEvent.click(screen.getByRole('button', { name: '滚动到最新内容' }))
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 2000 }))
    expect(onContentClick).not.toHaveBeenCalled()
  })

  it('读者自己滚到底后箭头熄灭（scroll 事件重量几何）', () => {
    const { container, rerender } = render(<Player state={manual} onChoose={vi.fn()} />)
    const content = container.querySelector<HTMLElement>('.player-content')!
    stubGeometry(content, { scrollTop: 0, clientHeight: 600, scrollHeight: 2000 })
    rerender(<Player state={{ ...manual }} onChoose={vi.fn()} />)
    expect(screen.getByRole('button', { name: '滚动到最新内容' })).toBeInTheDocument()

    content.scrollTop = 1400
    fireEvent.scroll(content)
    expect(screen.queryByRole('button', { name: '滚动到最新内容' })).toBeNull()
  })
})
