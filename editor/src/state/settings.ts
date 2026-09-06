import type { CommandId } from '../shortcuts/registry'
import { isRebindable } from '../shortcuts/registry'
import { isBindable } from '../shortcuts/keys'
import { COMMAND_NAMES } from '@kiny/engine'

/** 快捷键自定义覆盖分片：commandId → 规范键串（生效绑定 = 覆盖 ?? 默认）。 */
export type ShortcutOverrides = Partial<Record<CommandId, string>>

export interface Settings {
  codeFont: string
  codeSize: number
  codeLh: number
  proseFont: string
  proseSize: number
  proseLh: number
  /** 自动恢复草稿（spec §6）：脏缓冲后台写草稿、崩溃后重开检测恢复。默认开。 */
  autosaveRecovery: boolean
  /** 预览随机种子：开启后每次「重开预览」（↺）换新随机种子；关则恒用固定种子（确定性）。默认关。 */
  previewRandomSeed: boolean
  /** 预览应用作品主题（项目内 css / 字体）：默认开；作者 css 越界污染编辑器 UI 时可一键关。 */
  previewProjectTheme: boolean
  /** AI 对话记录自动清理阈值（天）：距今超此天数无新增的对话在启动时删除。null = 关闭（永久保留）。默认 30。 */
  aiChatRetentionDays: number | null
  /** 外部控制（T040）：开启后本地起 HTTP 服务，供 CLI/skill 经动作层驱动编辑器。默认关。 */
  externalControl: boolean
  /** 快捷键自定义覆盖；缺省 / 空对象 = 全用默认绑定。 */
  shortcuts: ShortcutOverrides
  /** null = 动态跟随 engine 默认常用项；数组（含 []）= 用户显式自定义顺序。 */
  favoriteCommands: string[] | null
}

export const SETTINGS_KEY = 'kiny-editor-settings'

/** 字体回退栈（不含栈首与前导逗号）。栈首由用户所选/自定义拼到前面。 */
export const CODE_FONT_FALLBACK = `ui-monospace, 'SF Mono', Menlo, 'Noto Sans Mono CJK SC', monospace`
export const PROSE_FONT_FALLBACK = `'Noto Serif SC', STSong, serif`

export const DEFAULT_SETTINGS: Settings = {
  codeFont: `'JetBrains Mono', ${CODE_FONT_FALLBACK}`,
  codeSize: 13,
  codeLh: 1.7,
  proseFont: `'Songti SC', ${PROSE_FONT_FALLBACK}`,
  proseSize: 16.5,
  proseLh: 1.95,
  autosaveRecovery: true,
  previewRandomSeed: false,
  previewProjectTheme: true,
  aiChatRetentionDays: 30,
  externalControl: false,
  shortcuts: {},
  favoriteCommands: null,
}

/** AI 对话保留天数边界（自动清理开启时可调范围）。 */
export const AI_CHAT_RETENTION_BOUNDS = { min: 1, max: 365 } as const

export const SETTINGS_BOUNDS = {
  codeSize: { min: 12, max: 20, step: 1 },
  codeLh: { min: 1.2, max: 2.2, step: 0.1 },
  proseSize: { min: 14, max: 22, step: 0.5 },
  proseLh: { min: 1.5, max: 2.4, step: 0.05 },
} as const

export interface FontPreset { label: string; value: string }

export const CODE_FONTS: FontPreset[] = [
  { label: 'JetBrains Mono（内嵌）', value: DEFAULT_SETTINGS.codeFont },
  { label: 'Cascadia Code', value: `'Cascadia Code', ${CODE_FONT_FALLBACK}` },
  { label: 'Consolas', value: `Consolas, ${CODE_FONT_FALLBACK}` },
  { label: 'SF Mono', value: `'SF Mono', ${CODE_FONT_FALLBACK}` },
]

export const PROSE_FONTS: FontPreset[] = [
  { label: '系统衬线（Songti / Noto Serif）', value: DEFAULT_SETTINGS.proseFont },
  { label: '系统黑体（PingFang / Noto Sans）', value: `'PingFang SC', 'Noto Sans SC', 'Hiragino Sans GB', sans-serif` },
]

const clampNum = (v: number, b: { min: number; max: number }, fallback: number) =>
  Number.isFinite(v) ? Math.min(b.max, Math.max(b.min, v)) : fallback

export function clampSettings(s: Settings): Settings {
  return {
    ...s,
    codeSize: clampNum(s.codeSize, SETTINGS_BOUNDS.codeSize, DEFAULT_SETTINGS.codeSize),
    codeLh: clampNum(s.codeLh, SETTINGS_BOUNDS.codeLh, DEFAULT_SETTINGS.codeLh),
    proseSize: clampNum(s.proseSize, SETTINGS_BOUNDS.proseSize, DEFAULT_SETTINGS.proseSize),
    proseLh: clampNum(s.proseLh, SETTINGS_BOUNDS.proseLh, DEFAULT_SETTINGS.proseLh),
    autosaveRecovery: typeof s.autosaveRecovery === 'boolean' ? s.autosaveRecovery : DEFAULT_SETTINGS.autosaveRecovery,
    previewRandomSeed: typeof s.previewRandomSeed === 'boolean' ? s.previewRandomSeed : DEFAULT_SETTINGS.previewRandomSeed,
    previewProjectTheme: typeof s.previewProjectTheme === 'boolean' ? s.previewProjectTheme : DEFAULT_SETTINGS.previewProjectTheme,
    aiChatRetentionDays: clampRetention(s.aiChatRetentionDays),
    externalControl: typeof s.externalControl === 'boolean' ? s.externalControl : DEFAULT_SETTINGS.externalControl,
    shortcuts: sanitizeShortcuts(s.shortcuts),
    favoriteCommands: sanitizeFavoriteCommands(s.favoriteCommands),
  }
}

/** 常用命令三态校正：损坏回 null；合法数组去重、移除未知项且保持相对顺序。 */
export function sanitizeFavoriteCommands(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null
  if (!Array.isArray(raw) || raw.some((name) => typeof name !== 'string')) return null
  const seen = new Set<string>()
  const out: string[] = []
  for (const name of raw as string[]) {
    if (!COMMAND_NAMES.has(name) || seen.has(name)) continue
    seen.add(name)
    out.push(name)
  }
  return out
}

/** 清洗快捷键覆盖：只保留「可重绑命令 + 通过可绑校验」的项，其余丢弃（不落损坏数据）。 */
export function sanitizeShortcuts(raw: unknown): ShortcutOverrides {
  if (!raw || typeof raw !== 'object') return {}
  const out: ShortcutOverrides = {}
  for (const [id, keys] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof keys !== 'string') continue
    try {
      if (isRebindable(id as CommandId) && isBindable(keys).ok) out[id as CommandId] = keys
    } catch {
      /* 未知命令 id：忽略 */
    }
  }
  return out
}

/** 清洗保留天数：null（关闭）保留；有效正整数夹紧到边界；其余回默认。 */
function clampRetention(v: unknown): number | null {
  if (v === null) return null
  if (typeof v === 'number' && Number.isFinite(v) && v >= 1) {
    return Math.min(AI_CHAT_RETENTION_BOUNDS.max, Math.max(AI_CHAT_RETENTION_BOUNDS.min, Math.floor(v)))
  }
  return DEFAULT_SETTINGS.aiChatRetentionDays
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    return clampSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) })
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))
  } catch {
    /* 存储不可用时静默——与现有 theme/view 持久化一致 */
  }
}

export function applySettingsVars(s: Settings): void {
  const root = document.documentElement.style
  root.setProperty('--code-font', s.codeFont)
  root.setProperty('--code-size', `${s.codeSize}px`)
  root.setProperty('--code-lh', `${s.codeLh}`)
  root.setProperty('--prose-font', s.proseFont)
  root.setProperty('--prose-size', `${s.proseSize}px`)
  root.setProperty('--prose-lh', `${s.proseLh}`)
}

/** 剥掉可截断 / 逃逸 CSS 的字符，防样式注入。 */
export function sanitizeFontName(input: string): string {
  return input.replace(/[;{}<>]/g, '')
}
