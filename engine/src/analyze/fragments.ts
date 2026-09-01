import type { ProjectFile, ContentBlock, InlineSegment } from '../parser/ast'
import type { Scope } from './types'
import { visitBlockTree } from '../parser/visit'
import { scanInline } from '../parser/inline'
import { ParseError } from '../parser/errors'
import { stringLiteralValue } from './literals'

export interface RawFragment {
  code: string
  file: string
  line: number
  scope: Scope
  mode: 'expr' | 'stmt'
  /** 该片段来自 `@panel` 模板串内的插值——面板模板长驻，作用域寿命与别处不同，见 checkVariables。 */
  panelTemplate?: true
}

/** 走查一个文件，收集全部 JS 片段。 */
export function collectFragments(file: ProjectFile): RawFragment[] {
  const out: RawFragment[] = []
  const path = file.path

  const pushExpr = (code: string, line: number, scope: Scope) =>
    out.push({ code, file: path, line, scope, mode: 'expr' })
  const pushStmt = (code: string, line: number, scope: Scope) =>
    out.push({ code, file: path, line, scope, mode: 'stmt' })

  const fromSegments = (segs: InlineSegment[], line: number, scope: Scope) => {
    for (const s of segs) if (s.kind === 'interp') pushExpr(s.code, line, scope)
  }

  /**
   * `@panel(槽位, 模板)` 的模板实参若是字符串字面量，把串内的 `{插值}` 也收进来——模板每个事件边界
   * 重估，其中的变量与正文插值同权，不收就等于作者在面板里写错变量名毫无提示，直到运行期某个边界才
   * 整篇抛 `x is not defined` 停住（笔误若落在属性上，如 `{p.hpp}`，则连错都不报、只渲染成空串）。
   *
   * 取值用 stringLiteralValue（还原转义），与运行期 `String(evalArg(...))` 同构——取引号之间的源码
   * 原文会让任何带 `\n` 的模板（多行状态栏的常规写法）整条漏检。扫法则与运行期登记
   * （Story.parsePanelTemplate）同为 scanInline。模板是表达式（变量 / 拼接 / 反引号）时静态展不开，
   * 不收——运行期兜底，属正确边界。
   *
   * 片段带 `panelTemplate` 标记：作用域照常是宿主 knot（模板在该 knot 内求值确实看得见它的局部），
   * 但模板登记后长期驻留、每个事件边界重估，而 `switchKnot` 一进新 knot 就重建局部作用域——
   * 引用宿主 knot 的局部变量 / 参数，剧情一离开该 knot 重估就会抛。该风险由 checkVariables 据此
   * 标记另发 warning，不并入 undeclared-var（那些变量确实声明过，且未离开该 knot 前工作正常）。
   */
  const fromPanelTemplate = (arg: string, line: number, scope: Scope) => {
    const src = stringLiteralValue(arg)
    if (src === null) return
    // 串内未闭合的 `{` 会让 scanInline 抛（正文里这一步发生在 parse 期，模板串则要到登记时才扫到）。
    // 分析期不能因此整个崩掉——放过，该形态错误由 checks/commands.ts 的 @panel 分支报 panel-template。
    let segs: InlineSegment[]
    try {
      segs = scanInline(src, 0, line, path).segments
    } catch (e) {
      if (!(e instanceof ParseError)) throw e
      return
    }
    for (const s of segs) {
      if (s.kind === 'interp') out.push({ code: s.code, file: path, line, scope, mode: 'expr', panelTemplate: true })
    }
  }

  // scope 在一棵 knot 树内恒定，闭包捕获即可。叶元素在 element、choice/branch 的内联片段在对应钩子提取，
  // choiceGroup/conditional 的下钻交给 visitBlockTree。
  const walkBlock = (block: ContentBlock, scope: Scope) =>
    visitBlockTree<void>(block, undefined, {
      element: (el) => {
        switch (el.kind) {
          case 'text':
            fromSegments(el.segments, el.line, scope)
            break
          case 'divert':
          case 'command':
            for (const a of el.args) pushExpr(a, el.line, scope)
            if (el.kind === 'divert' && el.targetExpr !== undefined) pushExpr(el.targetExpr, el.line, scope)
            if (el.kind === 'command' && el.name === 'panel' && el.args.length === 2) {
              fromPanelTemplate(el.args[1]!, el.line, scope)
            }
            break
          case 'logicLine':
          case 'logicBlock':
            pushStmt(el.code, el.line, scope)
            break
        }
      },
      choice: (c) => {
        if (c.condition !== null) pushExpr(c.condition, c.line, scope)
        fromSegments(c.before, c.line, scope)
        if (c.inner !== null) fromSegments(c.inner, c.line, scope)
        fromSegments(c.after, c.line, scope)
        if (c.resultDivert !== null) {
          for (const a of c.resultDivert.args) pushExpr(a, c.line, scope)
          if (c.resultDivert.targetExpr !== undefined) pushExpr(c.resultDivert.targetExpr, c.line, scope)
        }
      },
      branch: (b) => {
        if (b.condition !== null) pushExpr(b.condition, b.line, scope)
      },
    })

  walkBlock(file.preamble, { kind: 'global' })
  for (const knot of file.knots) {
    const scope: Scope = { kind: 'knot', name: knot.name }
    walkBlock(knot.body, scope)
    for (const stitch of knot.stitches) walkBlock(stitch.body, scope)
  }
  return out
}
