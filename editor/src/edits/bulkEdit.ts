/**
 * 一批跨文件的缓冲改动，以及它的一次性撤销。
 *
 * 多文件改动**无法**靠 CodeMirror 的 undo——没打开的文件根本没有编辑器实例。所以批量替换
 * 这类操作自带一个后悔键：动手前记下受影响文件的原文，之后一次全还原。
 *
 * 只保留最近一次；改动只落编辑缓冲、不写盘。
 */

export interface BulkEdit {
  /** 人话描述，提示条用：「已替换 12 处（3 个文件）」 */
  label: string
  /** 只含真被改动的文件：path → 改动前原文 */
  before: Record<string, string>
  /** path → 改动后新文 */
  after: Record<string, string>
}

/**
 * 从「当前缓冲」与「打算写成的样子」建一次批量改动。与原文相同的条目自动剔除，
 * 当前缓冲里不存在的路径忽略（这期间文件可能已被删）。一处都没改则返回 null——
 * 不留一条空的可撤销记录去顶掉上一条真有内容的。
 */
export function makeBulkEdit(
  label: string,
  current: Readonly<Record<string, string>>,
  next: Readonly<Record<string, string>>,
): BulkEdit | null {
  const before: Record<string, string> = {}
  const after: Record<string, string> = {}
  let count = 0
  for (const [path, text] of Object.entries(next)) {
    const old = current[path]
    if (old === undefined || old === text) continue
    before[path] = old
    after[path] = text
    count++
  }
  return count === 0 ? null : { label, before, after }
}

/**
 * 计算撤销要写回什么。
 *
 * **只还原当前缓冲仍等于 `after` 的文件。** 不核对就直接写回 `before`，会把作者在这次批量
 * 操作之后写的东西一起吃掉——那比不给撤销更糟。被跳过的文件如实报出来，让人知道有几份
 * 没还原、该自己去看。
 */
export function planUndo(
  edit: BulkEdit,
  current: Readonly<Record<string, string>>,
): { restore: Record<string, string>; skipped: string[] } {
  const restore: Record<string, string> = {}
  const skipped: string[] = []
  for (const path of Object.keys(edit.after)) {
    if (current[path] === edit.after[path]) restore[path] = edit.before[path]!
    else skipped.push(path)
  }
  return { restore, skipped }
}
