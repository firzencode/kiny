import type { OutputEvent, RichSpan, PanelSlot } from '@kiny/engine'

type CommandEvent = Extract<OutputEvent, { kind: 'command' }>

/** 把资源文件名解析为可用 URL（web 拼 base、editor 走 convertFileSrc、测试给桩）。平台中立落点。 */
export type ResolveAsset = (filename: string) => string

/** 正文推进模式：line = 逐段等点击；flow = 一路流到选项（默认）。 */
export type StepMode = 'line' | 'flow'

/** 阅读视角滚动策略：auto = 新内容进来滚到底（默认）；manual = 播放层不主动滚，视角归读者。 */
export type ScrollMode = 'auto' | 'manual'

/** 当前背景的局部处理：theme = 走作品 token；no_blur = 只取消当前背景模糊。 */
export type BgTreatment = 'theme' | 'no_blur'

/** 打字机默认值（集中定义）。80 字/秒（12.5ms/字）出字利落不候读；
 * 淡入 300ms ≈ 24 字的滚动渐显窗口——不调任何参数也有可感知的柔和淡入。 */
export const DEFAULT_TEXT_SPEED = 80 // 字 / 秒
export const DEFAULT_TEXT_FADE = 300 // ms

/** 宿主当前的视觉/音频/呈现意图。纯数据，由 React effect / 播放壳落地为真实副作用。 */
export interface HostState {
  bg: string | null
  bgm: { src: string; playing: boolean; volume?: number } | null
  /** 正文推进模式（@step_mode），默认 flow。 */
  stepMode: StepMode
  /**
   * 阅读视角滚动策略（@scroll_mode），默认 auto。
   * ⚠ 本字段是后加的：**读回来的老存档里它确实不存在**（类型说有、运行期是 undefined）。
   * 读它一律经 `host/scroll.ts` 的 `shouldAutoScroll`（那里按「不是 manual 就是 auto」判），
   * 别在别处写 `=== 'auto'` —— 那对每一份老存档都会静默判错。
   */
  scrollMode: ScrollMode
  /** 当前背景的局部处理；老存档可能缺失，读取须经 effectiveBgTreatment。 */
  bgTreatment: BgTreatment
  /** 打字机出字速度（字 / 秒，@text_speed）；0 = 瞬显。 */
  textSpeed: number
  /** 每字淡入时长（ms，@text_fade）；0 = 无淡入。 */
  textFade: number
  /**
   * 固定区域内容（`@panel` 活模板的最新求值结果）。缺席 = 该槽未登记 / 已清空，不渲染。
   * 与 bg / bgm 并列的持续状态：随播放态序列化，读档即渲染。
   */
  panels: { left?: RichSpan[]; right?: RichSpan[]; bottom?: RichSpan[]; after?: RichSpan[] }
}

export const emptyHost: HostState = {
  bg: null,
  bgm: null,
  stepMode: 'flow',
  scrollMode: 'auto',
  bgTreatment: 'theme',
  textSpeed: DEFAULT_TEXT_SPEED,
  textFade: DEFAULT_TEXT_FADE,
  panels: {},
}

/** 老存档兼容：只有显式 no_blur 才取消当前背景模糊。 */
export function effectiveBgTreatment(s: { bgTreatment?: unknown }): BgTreatment {
  return s.bgTreatment === 'no_blur' ? 'no_blur' : 'theme'
}

/**
 * 固定区域更新（engine 的 `panel` 事件）→ HostState.panels。
 * 空 spans = 清空并隐藏该槽（删键，而非留空数组——渲染层据「有无键」决定是否出容器）。
 */
export function applyPanel(s: HostState, slot: PanelSlot, spans: RichSpan[]): HostState {
  const panels = { ...s.panels }
  if (spans.length === 0) delete panels[slot]
  else panels[slot] = spans
  return { ...s, panels }
}

/** 非负有限数取值，否则回落。 */
function nonNeg(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

/** 老存档可能没有 volume：按改动前的满音量播放。 */
export function effectiveBgmVolume(bgm: { volume?: unknown }): number {
  const n = Number(bgm.volume)
  return bgm.volume == null || !Number.isFinite(n) ? 1 : Math.min(1, Math.max(0, n))
}

/** spec §11.1 命令 → HostState 转移。意外命令原样返回。纯函数。 */
export function applyCommand(s: HostState, e: CommandEvent, resolve: ResolveAsset): HostState {
  const url = (name: unknown) => resolve(String(name))
  switch (e.name) {
    case 'bg_show':
      return { ...s, bg: url(e.args[0]), bgTreatment: e.args[1] === 'no_blur' ? 'no_blur' : 'theme' }
    case 'bg_hide':
      return { ...s, bg: null, bgTreatment: 'theme' }
    case 'bgm_play':
      return { ...s, bgm: { src: url(e.args[0]), playing: true, volume: effectiveBgmVolume({ volume: e.args[1] }) } }
    case 'bgm_pause':
      return { ...s, bgm: s.bgm ? { ...s.bgm, playing: false } : null }
    case 'bgm_stop':
      return { ...s, bgm: null }
    case 'step_mode':
      return { ...s, stepMode: e.args[0] === 'line' ? 'line' : 'flow' }
    case 'scroll_mode':
      // 非法档位回落默认、不产诊断（同 step_mode 的宽松兜底）：呈现设定写错了只是不生效，
      // 不该阻断编译。
      return { ...s, scrollMode: e.args[0] === 'manual' ? 'manual' : 'auto' }
    case 'text_speed':
      return { ...s, textSpeed: nonNeg(e.args[0], s.textSpeed) }
    case 'text_fade':
      return { ...s, textFade: nonNeg(e.args[0], s.textFade) }
    default:
      console.warn(`player: 未实现的命令 @${e.name}`)
      return s
  }
}
