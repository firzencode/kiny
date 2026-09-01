import { parse } from '@kiny/engine'
import type { ContentBlock, InlineSegment, ProjectFile } from '@kiny/engine'

/**
 * 一份 `.kin` 的写作量与结构概览。
 *
 * `words` 只算**读者会读到的正文**——正文行、选项文本、条件分支体里的字面文字。命令、跳转、
 * 逻辑行 / 块、`{插值}` 表达式都不算：它们是作品的骨架而非稿子，作者问「我写了多少」时想知道的
 * 是读者会读到的量。富文本标签同理不计，标签里包着的文字照算。中文习惯不计空白。
 */
export interface TextStats {
  words: number
  lines: number
  knots: number
  stitches: number
  choices: number
  commands: number
  diverts: number
}

export function emptyStats(): TextStats {
  return { words: 0, lines: 0, knots: 0, stitches: 0, choices: 0, commands: 0, diverts: 0 }
}

/** 非空白字符数。 */
function countChars(s: string): number {
  // 零宽字符（从网页粘贴时常带进来）不该算字：`\s` 不含它们。
  return [...s.replace(/[\s\u200B-\u200D\uFEFF]+/gu, '')].length
}

/** 一行（或一个选项行）里的字面文字；插值与换行段不算。 */
function addSegments(segs: InlineSegment[], acc: TextStats): void {
  let text = ''
  for (const s of segs) if (s.kind === 'literal') text += s.value
  acc.words += countChars(text)
}

function walkBlock(block: ContentBlock, acc: TextStats): void {
  for (const el of block) {
    switch (el.kind) {
      case 'text':
        addSegments(el.segments, acc)
        break
      case 'command':
        acc.commands++
        break
      case 'divert':
        acc.diverts++
        break
      case 'choiceGroup':
        for (const c of el.choices) {
          acc.choices++
          // 三段本是同一行（`前[中]后`），合起来算。
          addSegments([...c.before, ...(c.inner ?? []), ...c.after], acc)
          if (c.resultDivert !== null) acc.diverts++
          walkBlock(c.body, acc)
        }
        break
      case 'conditional':
        for (const b of el.branches) walkBlock(b.body, acc)
        break
      // logicLine / logicBlock：是逻辑不是稿子，不计入任何一项。
    }
  }
}

/**
 * 统计一份 `.kin`；**解析不了就返回 null**。
 *
 * 不为语法不完整的文件另写一套行级估算——那等于用一套近似规则去复制解析器，而解析器的语法
 * 还在演进，永远追不平；给出的近似值也只是个可能错的数。作者敲正文时语法几乎一直是完整的
 * （一行中文就是合法的正文行），真正解析不了的时刻——插值敲到一半、`~~~` 块刚开头——
 * 他正在写逻辑而不是写稿子，那会儿字数栏停一下比给个假数好。
 */
export function countText(source: string, path: string): TextStats | null {
  // 遍历一并进 try：它若抛（将来 AST 加变体、或超深嵌套爆栈），异常会逐层逃出调用方的
  // 循环与 setTimeout，那一轮**整个项目**的统计都写不进去，状态栏于是一直挂着上次的旧数字
  // 越写越错，且毫无迹象——比按契约显示 `—` 糟得多。坏文件只该把自己变成 null。
  try {
    const file: ProjectFile = parse(source, path)
    const acc = emptyStats()
    // 结尾换行之后的空串不是一行。注意 `lines` 是**源码物理行数**（含注释、`~~~` 块体、空行），
    // 与其余几项「只看正文与结构」的口径不同——它答的是「这份文件多长」。
    acc.lines = source === '' ? 0 : source.split('\n').length - (source.endsWith('\n') ? 1 : 0)
    walkBlock(file.preamble, acc)
    for (const knot of file.knots) {
      acc.knots++
      walkBlock(knot.body, acc)
      for (const stitch of knot.stitches) {
        acc.stitches++
        walkBlock(stitch.body, acc)
      }
    }
    return acc
  } catch {
    return null
  }
}

/** 汇总多份文件（解析不了的已在调用侧滤掉）。 */
export function sumStats(all: readonly TextStats[]): TextStats {
  const t = emptyStats()
  for (const s of all) {
    t.words += s.words
    t.lines += s.lines
    t.knots += s.knots
    t.stitches += s.stitches
    t.choices += s.choices
    t.commands += s.commands
    t.diverts += s.diverts
  }
  return t
}
