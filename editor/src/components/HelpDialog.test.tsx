import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HelpDialog } from './HelpDialog'
import { COMMAND_CATALOG } from '@kiny/engine'

describe('HelpDialog', () => {
  it('screen=null 时不渲染任何浮层', () => {
    const { container } = render(<HelpDialog screen={null} onClose={vi.fn()} />)
    expect(container.querySelector('.help-scrim')).toBeNull()
  })

  it('关于屏：字标、副标题、版本四格', () => {
    render(<HelpDialog screen="about" onClose={vi.fn()} />)
    expect(screen.getByText('互动叙事编辑器')).toBeInTheDocument()
    expect(screen.getByText('播放层')).toBeInTheDocument()
    expect(screen.getByText('Apache-2.0')).toBeInTheDocument()
    expect(screen.getByText(/firzencode/)).toBeInTheDocument()
  })

  it('语法参考屏：标题与分节内容', () => {
    render(<HelpDialog screen="syntax" onClose={vi.fn()} />)
    expect(screen.getByText('语法参考')).toBeInTheDocument()
    // 小节标题在导航与内容里各出现一次，故用 getAllByText
    expect(screen.getAllByText('节点').length).toBeGreaterThan(0)
    expect(screen.getAllByText('带参节点').length).toBeGreaterThan(0)
    expect(screen.getAllByText('文本变体').length).toBeGreaterThan(0)
    expect(screen.getAllByText('内联富文本').length).toBeGreaterThan(0)
    expect(screen.getAllByText('内置命令').length).toBeGreaterThan(0)
    expect(screen.getAllByText('背景呈现').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/no_blur/).length).toBeGreaterThan(0)
  })

  it('语法参考屏：动态跳转（$nodes / -> {表达式}）有条目', () => {
    render(<HelpDialog screen="syntax" onClose={vi.fn()} />)
    expect(screen.getAllByText('动态跳转').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/\$nodes/).length).toBeGreaterThan(0)
  })

  it('内置命令速查从 engine 目录覆盖每条模板、签名和一句话用途', () => {
    render(<HelpDialog screen="syntax" onClose={vi.fn()} />)
    const text = document.getElementById('help-sec-cmd')!.textContent ?? ''
    for (const command of COMMAND_CATALOG) {
      expect(text).toContain(command.template)
      expect(text).toContain(command.signature)
      expect(text).toContain(command.description)
    }
  })

  it('Esc 关闭', async () => {
    const onClose = vi.fn()
    render(<HelpDialog screen="about" onClose={onClose} />)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('点遮罩关闭；点对话框内部不关闭', async () => {
    const onClose = vi.fn()
    const { container } = render(<HelpDialog screen="about" onClose={onClose} />)
    await userEvent.click(container.querySelector('.help-dlg')!)
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(container.querySelector('.help-scrim')!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('关于屏：标注内嵌字体 JetBrains Mono 的 OFL 许可', () => {
    render(<HelpDialog screen="about" onClose={vi.fn()} />)
    expect(screen.getByText(/JetBrains Mono/)).toBeInTheDocument()
    expect(screen.getByText(/OFL/)).toBeInTheDocument()
  })
})
