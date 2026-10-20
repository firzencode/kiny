import { describe, it, expect } from 'vitest'
import type { OutputEvent } from '@kiny/engine'
import {
  emptyHost, applyCommand, applyPanel, effectiveBgTreatment, effectiveBgmVolume,
  DEFAULT_TEXT_SPEED, DEFAULT_TEXT_FADE, type ResolveAsset,
} from './commands'

const cmd = (name: string, args: unknown[]): Extract<OutputEvent, { kind: 'command' }> => ({
  kind: 'command', name, args,
})
const RESOLVE: ResolveAsset = (name) => 'demo/assets/' + name

describe('applyCommand', () => {
  it('bg_show 设背景图 URL（经 resolveAsset）', () => {
    expect(applyCommand(emptyHost, cmd('bg_show', ['harbor.jpg']), RESOLVE)).toMatchObject({
      bg: 'demo/assets/harbor.jpg', bgTreatment: 'theme',
    })
  })
  it('bg_show no_blur 只作用于当前背景；省略或非法值下一张复位 theme', () => {
    const clear = applyCommand(emptyHost, cmd('bg_show', ['a.jpg', 'no_blur']), RESOLVE)
    expect(clear.bgTreatment).toBe('no_blur')
    expect(applyCommand(clear, cmd('bg_show', ['b.jpg']), RESOLVE).bgTreatment).toBe('theme')
    expect(applyCommand(clear, cmd('bg_show', ['c.jpg', 'sharp']), RESOLVE).bgTreatment).toBe('theme')
  })
  it('bg_hide 清背景并复位局部 treatment', () => {
    const shown = applyCommand(emptyHost, cmd('bg_show', ['a.jpg', 'no_blur']), RESOLVE)
    expect(applyCommand(shown, cmd('bg_hide', []), RESOLVE)).toMatchObject({ bg: null, bgTreatment: 'theme' })
  })
  it('bgm_play 设音乐意图为 playing', () => {
    expect(applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3']), RESOLVE).bgm).toEqual({
      src: 'demo/assets/loop.mp3', playing: true, volume: 1,
    })
  })
  it('bgm_play 可设 0–1 音量，同曲调整不必换文件', () => {
    const quiet = applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3', 0.25]), RESOLVE)
    expect(quiet.bgm).toEqual({ src: 'demo/assets/loop.mp3', playing: true, volume: 0.25 })
    expect(applyCommand(quiet, cmd('bgm_play', ['loop.mp3', 0.7]), RESOLVE).bgm?.volume).toBe(0.7)
    expect(applyCommand(quiet, cmd('bgm_pause', []), RESOLVE).bgm?.volume).toBe(0.25)
  })
  it('bgm 音量越界时钳制，旧存档无音量字段时按原音量播放', () => {
    expect(applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3', -0.2]), RESOLVE).bgm?.volume).toBe(0)
    expect(applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3', 1.5]), RESOLVE).bgm?.volume).toBe(1)
    expect(effectiveBgmVolume({ volume: undefined })).toBe(1)
  })
  it('bgm_pause 保留 src、置 playing=false', () => {
    const playing = applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3']), RESOLVE)
    expect(applyCommand(playing, cmd('bgm_pause', []), RESOLVE).bgm).toEqual({
      src: 'demo/assets/loop.mp3', playing: false, volume: 1,
    })
  })
  it('bgm_stop 清音乐', () => {
    const playing = applyCommand(emptyHost, cmd('bgm_play', ['loop.mp3']), RESOLVE)
    expect(applyCommand(playing, cmd('bgm_stop', []), RESOLVE).bgm).toBeNull()
  })
  it('bgm_pause 在无音乐时不崩、保持 null', () => {
    expect(applyCommand(emptyHost, cmd('bgm_pause', []), RESOLVE).bgm).toBeNull()
  })
  it('默认 host：stepMode=flow、打字机默认值', () => {
    expect(emptyHost.stepMode).toBe('flow')
    expect(emptyHost.textSpeed).toBe(DEFAULT_TEXT_SPEED)
    expect(emptyHost.textFade).toBe(DEFAULT_TEXT_FADE)
  })
  it('默认 host：scrollMode=auto（不写 @scroll_mode 的作品行为一字不变）', () => {
    expect(emptyHost.scrollMode).toBe('auto')
  })
  it('默认 host：bgTreatment=theme', () => {
    expect(emptyHost.bgTreatment).toBe('theme')
  })
  it('老存档缺字段时按 theme 读取', () => {
    const legacy = { ...emptyHost, bgTreatment: undefined }
    expect(effectiveBgTreatment(legacy)).toBe('theme')
  })
  it('背景 treatment 与其它呈现状态正交', () => {
    const configured = {
      ...emptyHost, stepMode: 'line' as const, scrollMode: 'manual' as const,
      textSpeed: 17, textFade: 41, bg: 'old', bgTreatment: 'no_blur' as const,
    }
    expect(applyCommand(configured, cmd('bg_show', ['new.jpg']), RESOLVE)).toEqual({
      ...configured, bg: 'demo/assets/new.jpg', bgTreatment: 'theme',
    })
  })
  it('scroll_mode("manual") 切到手动，视角归读者', () => {
    expect(applyCommand(emptyHost, cmd('scroll_mode', ['manual']), RESOLVE).scrollMode).toBe('manual')
  })
  it('scroll_mode("auto") 切回自动', () => {
    const manual = applyCommand(emptyHost, cmd('scroll_mode', ['manual']), RESOLVE)
    expect(applyCommand(manual, cmd('scroll_mode', ['auto']), RESOLVE).scrollMode).toBe('auto')
  })
  it('scroll_mode 非法档位回落 auto（同 step_mode 的宽松兜底，不阻断编译）', () => {
    const manual = applyCommand(emptyHost, cmd('scroll_mode', ['manual']), RESOLVE)
    expect(applyCommand(manual, cmd('scroll_mode', ['上下']), RESOLVE).scrollMode).toBe('auto')
    expect(applyCommand(manual, cmd('scroll_mode', []), RESOLVE).scrollMode).toBe('auto')
  })
  it('step_mode 切逐行 / 流动；非法值回落 flow', () => {
    expect(applyCommand(emptyHost, cmd('step_mode', ['line']), RESOLVE).stepMode).toBe('line')
    const line = applyCommand(emptyHost, cmd('step_mode', ['line']), RESOLVE)
    expect(applyCommand(line, cmd('step_mode', ['flow']), RESOLVE).stepMode).toBe('flow')
    expect(applyCommand(line, cmd('step_mode', ['bogus']), RESOLVE).stepMode).toBe('flow')
  })
  it('text_speed / text_fade 取非负数；非法值保留原值', () => {
    expect(applyCommand(emptyHost, cmd('text_speed', [30]), RESOLVE).textSpeed).toBe(30)
    expect(applyCommand(emptyHost, cmd('text_speed', [0]), RESOLVE).textSpeed).toBe(0) // 0=瞬显
    expect(applyCommand(emptyHost, cmd('text_speed', [-5]), RESOLVE).textSpeed).toBe(DEFAULT_TEXT_SPEED)
    expect(applyCommand(emptyHost, cmd('text_fade', [200]), RESOLVE).textFade).toBe(200)
    expect(applyCommand(emptyHost, cmd('text_fade', ['x']), RESOLVE).textFade).toBe(DEFAULT_TEXT_FADE)
  })
  it('意外命令原样返回、不崩', () => {
    expect(applyCommand(emptyHost, cmd('unknown_cmd', []), RESOLVE)).toEqual(emptyHost)
  })
  it('不修改入参（纯）', () => {
    const before = { ...emptyHost }
    applyCommand(emptyHost, cmd('bg_show', ['a.jpg']), RESOLVE)
    expect(emptyHost).toEqual(before)
  })
})

describe('applyPanel', () => {
  it('默认 host：panels 为空对象', () => {
    expect(emptyHost.panels).toEqual({})
  })
  it('设槽内容；左 / 右 / 底各槽独立', () => {
    const s1 = applyPanel(emptyHost, 'left', [{ text: 'HP: 10' }])
    expect(s1.panels).toEqual({ left: [{ text: 'HP: 10' }] })
    const s2 = applyPanel(s1, 'right', [{ text: '菜单' }])
    const s3 = applyPanel(s2, 'bottom', [{ text: '第 1 章' }])
    expect(s3.panels).toEqual({ left: [{ text: 'HP: 10' }], right: [{ text: '菜单' }], bottom: [{ text: '第 1 章' }] })
  })
  it('同槽再设 = 替换', () => {
    const s1 = applyPanel(emptyHost, 'left', [{ text: '旧' }])
    expect(applyPanel(s1, 'left', [{ text: '新' }]).panels.left).toEqual([{ text: '新' }])
  })
  it('空 spans = 删键（清空并隐藏该槽）', () => {
    const s1 = applyPanel(emptyHost, 'left', [{ text: '有' }])
    expect(applyPanel(s1, 'left', []).panels.left).toBeUndefined()
    expect('left' in applyPanel(s1, 'left', []).panels).toBe(false)
  })
  it('不修改入参（纯）', () => {
    const s1 = applyPanel(emptyHost, 'left', [{ text: 'x' }])
    const before = JSON.parse(JSON.stringify(s1.panels))
    applyPanel(s1, 'bottom', [{ text: 'y' }])
    expect(s1.panels).toEqual(before)
  })
})
