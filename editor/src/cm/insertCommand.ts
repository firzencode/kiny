import type { KinCommandDescriptor } from '@kiny/engine'

export interface CommandInsertionPlan {
  readonly insert: string
  readonly selection: Readonly<{ anchor: number; head?: number }>
}

/**
 * 只规划当前选区的一次替换：同一行左/右仍有正文时各补一个换行，已有边界不重复。
 * 返回的是绝对 doc selection，调用方可直接放进同一个 CodeMirror transaction。
 */
export function planCommandInsertion(
  doc: string,
  selection: Readonly<{ from: number; to: number }>,
  command: KinCommandDescriptor,
): CommandInsertionPlan {
  const lineStart = doc.lastIndexOf('\n', Math.max(0, selection.from - 1)) + 1
  const newlineAfter = doc.indexOf('\n', selection.to)
  const lineEnd = newlineAfter < 0 ? doc.length : newlineAfter
  const leftHasText = /\S/.test(doc.slice(lineStart, selection.from))
  const rightHasText = /\S/.test(doc.slice(selection.to, lineEnd))
  const prefix = leftHasText ? '\n' : ''
  const suffix = rightHasText ? '\n' : ''
  const insert = `${prefix}${command.template}${suffix}`
  const templateFrom = selection.from + prefix.length
  if (command.firstEdit === null) {
    return { insert, selection: { anchor: templateFrom + command.template.length } }
  }
  return {
    insert,
    selection: {
      anchor: templateFrom + command.firstEdit.from,
      head: templateFrom + command.firstEdit.to,
    },
  }
}
