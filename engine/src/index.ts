// parser
export { parse, ParseError } from './parser'
export { validFont, validClass } from './parser/inline'
export { sortByPath } from './order'
export type {
  ProjectFile, Knot, Stitch, ContentBlock, ContentElement, TextLine, Divert,
  ChoiceGroup, Choice, Conditional, ConditionalBranch, LogicLine, LogicBlock,
  Command, InlineSegment, InlineStyle, RichTextIssue,
} from './parser'
// analyze
export { analyze, resolveStart, openingKnotName, COMMAND_CATALOG, COMMAND_NAMES } from './analyze'
export type { Diagnostic, AnalyzeResult, ValidatedProgram, KinCommandDescriptor } from './analyze'
// runtime
export { createStory, restoreStory, Story, RuntimeError, plainText, parseStoryReplayPoint } from './runtime'
export type { OutputEvent, ChoiceView, StoryOptions, StoryReplayPoint, StorySnapshot, RichSpan, PauseKind, PanelSlot } from './runtime'
// project（点名纯子模块，loadProject 已移出 engine）
export { validateManifest } from './project/manifest'
export { assembleProject } from './project/assemble'
export { loadProjectFromFiles } from './project/memory'
export { findManifest } from './project/locate'
export type { KinyMeta, LoadResult, ProjectError } from './project/types'
// 公共装配流水线（manifest 文本 + 文件集 → Story），三端薄封装共用
export { assembleFromFiles } from './assemble-story'
export type { AssembleOptions, AssembleResult, AssembleWarning } from './assemble-story'
// Explicit persistent data contracts (host supplies the backend).
export { StorageFault } from './storage/types'
export type { JsonValue, StorageRead, StorageFaultCode, StorageBackend, StorageExecution, StorageGetRequest, StorageSetRequest } from './storage/types'
export { copyStorageValue, encodeStorageRecord, decodeStorageRecord } from './storage/json'
export { usesStorage } from './storage/sites'
