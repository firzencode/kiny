import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Outline } from './Outline'
import type { OutlineItem } from '../syntax/kin'

const knot = (name: string, line: number, diverts = 0): OutlineItem =>
  ({ name, kind: 'knot', parent: null, line, diverts })
const stitch = (name: string, parent: string, line: number, diverts = 0): OutlineItem =>
  ({ name, kind: 'stitch', parent, line, diverts })

const nodes: OutlineItem[] = [knot('开场', 4, 1), knot('出发前', 7, 2), knot('末', 12, 1)]

describe('Outline', () => {
  it('列出全部节点名，点击以行号回调 onJump', async () => {
    const onJump = vi.fn()
    render(<Outline nodes={nodes} activeLine={1} onJump={onJump} />)
    expect(screen.getByText('开场')).toBeInTheDocument()
    expect(screen.getByText('出发前')).toBeInTheDocument()
    await userEvent.click(screen.getByText('出发前'))
    expect(onJump).toHaveBeenCalledWith(7)
  })

  it('activeLine 落在某节点区间 → 该节点高亮 active', () => {
    render(<Outline nodes={nodes} activeLine={8} onJump={vi.fn()} />)
    const li = screen.getByText('出发前').closest('li')
    expect(li).toHaveClass('active')
    expect(screen.getByText('开场').closest('li')).not.toHaveClass('active')
  })

  it('无节点 → 占位「尚无节点」', () => {
    render(<Outline nodes={[]} activeLine={1} onJump={vi.fn()} />)
    expect(screen.getByText('尚无节点')).toBeInTheDocument()
  })
})

describe('Outline —— 子节点', () => {
  const withStitches: OutlineItem[] = [
    knot('开场', 1, 3),
    stitch('子一', '开场', 4, 1),
    stitch('子二', '开场', 6, 1),
    knot('末', 8, 1),
  ]

  it('子节点列出来并缩进一级', () => {
    const { container } = render(<Outline nodes={withStitches} activeLine={1} onJump={vi.fn()} />)
    expect(screen.getByText('子一')).toBeInTheDocument()
    expect(screen.getByText('子一').closest('li')).toHaveClass('ostitch')
    expect(screen.getByText('开场').closest('li')).not.toHaveClass('ostitch')
    expect(container.querySelectorAll('.onode')).toHaveLength(4)
  })

  it('头部计数只数节点——子节点是节点的内部结构，混进去这个数就答不了「几个节点」', () => {
    render(<Outline nodes={withStitches} activeLine={1} onJump={vi.fn()} />)
    expect(screen.getByText('2', { selector: '.outline-tag' })).toBeInTheDocument()
  })

  it('点子节点以它自己的行号回调', async () => {
    const onJump = vi.fn()
    render(<Outline nodes={withStitches} activeLine={1} onJump={onJump} />)
    await userEvent.click(screen.getByText('子二'))
    expect(onJump).toHaveBeenCalledWith(6)
  })

  it('光标落在子节点体内时高亮的是那个子节点，不是宿主节点', () => {
    render(<Outline nodes={withStitches} activeLine={5} onJump={vi.fn()} />)
    expect(screen.getByText('子一').closest('li')).toHaveClass('active')
    expect(screen.getByText('开场').closest('li')).not.toHaveClass('active')
  })

  it('节点与子节点重名时只高亮命中的那一行——定位按行号而非名字', () => {
    const dup: OutlineItem[] = [knot('回廊', 1), knot('别处', 5), stitch('回廊', '别处', 7)]
    render(<Outline nodes={dup} activeLine={8} onJump={vi.fn()} />)
    const rows = screen.getAllByText('回廊').map((n) => n.closest('li'))
    expect(rows.filter((li) => li!.classList.contains('active'))).toHaveLength(1)
    expect(rows[1]).toHaveClass('active') // 子节点那一行
  })

  it('子节点悬停提示给限定名，跨节点引用时照着写就行', () => {
    render(<Outline nodes={withStitches} activeLine={1} onJump={vi.fn()} />)
    expect(screen.getByText('子一').closest('li')).toHaveAttribute('title', '开场.子一')
  })
})
