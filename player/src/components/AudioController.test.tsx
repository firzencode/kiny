import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render } from '@testing-library/react'
import { AudioController } from './AudioController'

let play: ReturnType<typeof vi.fn>
let pause: ReturnType<typeof vi.fn>

beforeEach(() => {
  play = vi.fn().mockResolvedValue(undefined)
  pause = vi.fn()
  // jsdom 不实现 media 元素的 play/pause —— 桩掉
  window.HTMLMediaElement.prototype.play = play
  window.HTMLMediaElement.prototype.pause = pause
})

describe('AudioController', () => {
  it('playing 时渲染 audio 并调用 play()', () => {
    const { container } = render(
      <AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />,
    )
    const audio = container.querySelector('audio')!
    expect(audio.getAttribute('src')).toContain('loop.mp3')
    expect(play).toHaveBeenCalled()
  })
  it('playing=false 时调用 pause()', () => {
    render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: false }} muted={false} />)
    expect(pause).toHaveBeenCalled()
  })
  it('同一首 BGM 只调音量，不重新调用 play()', () => {
    const track = { src: 'demo/assets/loop.mp3', playing: true, volume: 0.25 }
    const { container, rerender } = render(<AudioController bgm={track} muted={false} />)
    const audio = container.querySelector('audio')!
    expect(audio.volume).toBe(0.25)
    expect(play).toHaveBeenCalledTimes(1)
    rerender(<AudioController bgm={{ ...track, volume: 0.7 }} muted={false} />)
    expect(audio.volume).toBe(0.7)
    expect(play).toHaveBeenCalledTimes(1)
  })
  it('bgm 为 null 时不渲染 audio', () => {
    const { container } = render(<AudioController bgm={null} muted={false} />)
    expect(container.querySelector('audio')).toBeNull()
  })
  it('muted=true 时 audio.muted 同步为 true 且调用 pause()', () => {
    const { container } = render(
      <AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={true} />,
    )
    const audio = container.querySelector('audio')!
    expect(audio.muted).toBe(true)
    expect(pause).toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
  })

  it('自动播放被拦截后在下一次用户操作时重试，成功后不再重试', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    const { container } = render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    expect(play).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(container)
    expect(play).toHaveBeenCalledTimes(2)
    await act(async () => { await Promise.resolve() })
    fireEvent.pointerDown(container)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('键盘操作也能恢复被拦截的音乐', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    const { container } = render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    fireEvent.keyDown(container, { key: 'Enter' })
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('静音或停止后不再重试此前被拦截的音乐', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    const { container, rerender } = render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    rerender(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={true} />)
    fireEvent.pointerDown(container)
    expect(play).toHaveBeenCalledTimes(1)

    rerender(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: false }} muted={false} />)
    fireEvent.keyDown(container, { key: 'Enter' })
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('资源错误不触发用户操作重试', async () => {
    play.mockRejectedValueOnce(new DOMException('bad source', 'NotSupportedError'))
    const { container } = render(<AudioController bgm={{ src: 'demo/assets/missing.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    fireEvent.pointerDown(container)
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('旧音轨的迟到拒绝不为新音轨安装重试监听', async () => {
    let rejectOld!: (reason: unknown) => void
    play.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectOld = reject }))
    const { container, rerender } = render(<AudioController bgm={{ src: 'demo/assets/old.mp3', playing: true }} muted={false} />)
    rerender(<AudioController bgm={{ src: 'demo/assets/new.mp3', playing: true }} muted={false} />)
    await act(async () => { rejectOld(new DOMException('blocked', 'NotAllowedError')) })
    fireEvent.click(container)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('点静音按钮时不抢先重试被拦截的音乐', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    const { container } = render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    const toggle = document.createElement('button')
    toggle.className = 'audio-toggle'
    container.appendChild(toggle)
    fireEvent.pointerDown(toggle)
    fireEvent.click(toggle)
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('编辑器中点击播放区外部不会启动预览音乐', async () => {
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    const { container } = render(<AudioController bgm={{ src: 'demo/assets/loop.mp3', playing: true }} muted={false} />)
    await act(async () => { await Promise.resolve() })
    fireEvent.pointerDown(document.body)
    expect(play).toHaveBeenCalledTimes(1)
    fireEvent.pointerDown(container)
    expect(play).toHaveBeenCalledTimes(2)
  })
})
