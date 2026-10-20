// driver
export { initialState, advance, step, choose, chooseStep, submitInput, submitInputStep } from './driver/storyDriver'
export type { PlayState, LogEntry, InputView, AdvanceResult } from './driver/storyDriver'
export { replay, replayToStory } from './driver/replay'
export type { ReplayResult, ReplayToStoryResult, ReplayOptions, InteractionStep } from './driver/replay'
// host
export {
  emptyHost, applyCommand, effectiveBgTreatment,
  DEFAULT_TEXT_SPEED, DEFAULT_TEXT_FADE,
} from './host/commands'
export { shouldAutoScroll, hasMoreBelow, BOTTOM_SLACK } from './host/scroll'
export type { HostState, ResolveAsset, StepMode, ScrollMode, BgTreatment } from './host/commands'
// components
export { Player } from './components/Player'
export { InputBox } from './components/InputBox'
export type { RevealBinding } from './components/StoryLog'
export type { AwaitKind } from './components/RevealingLine'
// 作品前端资源（css 主题 + 字体）：发现 → 编译成一段 css → 注入
export { discoverAssets, familyOf } from './assets/discover'
export type { DiscoveredAssets } from './assets/discover'
export { buildProjectCss } from './assets/buildCss'
export { scopeCss } from './assets/scopeCss'
export type { AssetIssue, AssetSources } from './assets/buildCss'
export { rewriteCssUrls, resolveRelative } from './assets/rewrite'
export { ProjectStyles } from './assets/ProjectStyles'
// 角色台词着色：`characters.json` → 角色表，渲染入口按行首标注给 spans 着色
export { parseCharacters, slotColor, slotHexApprox, CHARACTERS_FILE, SLOT_HUES, EMPTY_CHARACTERS } from './characters/table'
export type { CharacterTable, CharacterInfo } from './characters/table'
// playback
export { usePlayback } from './playback/usePlayback'
export type { Playback } from './playback/usePlayback'
// Scoped browser persistence and private preview images.
export { resolveStorageScope, storageKey, createStorageExecution, createLocalStorageBackend, createLibraryStorage, captureStorageImage, createImageStorageBackend } from './storage/localStorage'
export type { StorageScope, StorageImage } from './storage/localStorage'
export { parseStorageTrace } from './storage/trace'
export type { StorageOperation, StorageTrace } from './storage/trace'
export { createLiveStorageSession, createHistoryStorageSession, createShadowStorageSession } from './storage/session'
export type { StorageSession } from './storage/session'
