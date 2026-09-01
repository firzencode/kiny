import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusBar } from './StatusBar'
import { emptyStats } from '../stats/countText'

const stats = (over: Partial<ReturnType<typeof emptyStats>> = {}) => ({ ...emptyStats(), ...over })

describe('StatusBar', () => {
  it('两档字数都常驻显示', () => {
    render(<StatusBar file={stats({ words: 120 })} project={stats({ words: 3400 })} />)
    expect(screen.getByText(/当前文件 120 字/)).toBeInTheDocument()
    expect(screen.getByText(/全项目 3400 字/)).toBeInTheDocument()
  })

  it('数不出来就显示 —，不带提示', () => {
    render(<StatusBar file={null} project={null} />)
    expect(screen.getByText(/当前文件 —/)).toBeInTheDocument()
    expect(screen.getByText(/全项目 —/)).toBeInTheDocument()
    expect(screen.getByText(/当前文件 —/)).not.toHaveAttribute('title')
    expect(screen.getByText(/全项目 —/)).not.toHaveAttribute('title')
  })

  // 0 与「数不出来」是两回事，不能都显示成 —。
  it('字数确实是 0 时显示「0 字」', () => {
    render(<StatusBar file={stats({ words: 0 })} project={stats({ words: 0 })} />)
    expect(screen.getByText(/当前文件 0 字/)).toBeInTheDocument()
    expect(screen.getByText(/全项目 0 字/)).toBeInTheDocument()
  })

  it('一档数得出、另一档数不出时各显示各的', () => {
    render(<StatusBar file={null} project={stats({ words: 7 })} />)
    expect(screen.getByText(/当前文件 —/)).toBeInTheDocument()
    expect(screen.getByText(/全项目 7 字/)).toBeInTheDocument()
  })

  it('悬停明细含节点 / 子节点 / 选项 / 命令 / 跳转 / 行数', () => {
    const file = stats({ words: 10, knots: 2, stitches: 1, choices: 3, commands: 4, diverts: 5, lines: 60 })
    render(<StatusBar file={file} project={stats()} />)
    const title = screen.getByText(/当前文件 10 字/).getAttribute('title') ?? ''
    expect(title).toContain('节点 2')
    expect(title).toContain('子节点 1')
    expect(title).toContain('选项 3')
    expect(title).toContain('命令 4')
    expect(title).toContain('跳转 5')
    expect(title).toContain('行数 60')
  })
})
