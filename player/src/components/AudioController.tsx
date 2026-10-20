import { useEffect, useRef } from 'react'
import { effectiveBgmVolume, type HostState } from '../host/commands'

/** 把 host.bgm 意图落地到一个循环 <audio>：src 变化时换源，playing 控制 play/pause。 */
export function AudioController({
  bgm, muted,
}: {
  bgm: HostState['bgm']
  muted: boolean
}) {
  const ref = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    if (ref.current && bgm) ref.current.volume = effectiveBgmVolume(bgm)
  }, [bgm?.volume])

  useEffect(() => {
    const el = ref.current
    if (!el || !bgm) return
    const playerRoot = el.closest('.player') ?? el.parentElement
    let active = true
    const detachRetry = () => {
      playerRoot?.removeEventListener('pointerdown', retry)
      playerRoot?.removeEventListener('keydown', retry)
      playerRoot?.removeEventListener('click', retry)
    }
    const retry = (event: Event) => {
      // 静音按钮由 muted 状态处理；这里抢先播放会让点「静音」时短暂出声。
      if (event.target instanceof Element && event.target.closest('.audio-toggle')) return
      detachRetry()
      tryPlay()
    }
    const tryPlay = () => {
      el.play().then(detachRetry, (error: unknown) => {
        // 只重试浏览器的自动播放限制；无效文件或解码失败不能靠点击恢复。
        if (!active || !error || typeof error !== 'object' || !('name' in error) || error.name !== 'NotAllowedError') return
        playerRoot?.addEventListener('pointerdown', retry)
        playerRoot?.addEventListener('keydown', retry)
        playerRoot?.addEventListener('click', retry)
      })
    }
    el.muted = muted // React 18 不会把 muted prop 同步到 DOM 属性，显式同步
    if (bgm.playing && !muted) {
      tryPlay()
    } else {
      el.pause()
    }
    return () => { active = false; detachRetry() }
  }, [bgm?.src, bgm?.playing, muted])

  if (!bgm) return null
  return <audio ref={ref} src={bgm.src} loop muted={muted} />
}
