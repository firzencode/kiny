import type { ProjectFile, ContentBlock } from '../../parser/ast'
import type { Diagnostic } from '../types'
import { COMMAND_NAMES, ASCII_IDENT, BUILTINS } from '../constants'
import { validClass, scanInline } from '../../parser/inline'
import { PANEL_SLOTS } from '../../runtime/types'
import { visitBlockTree } from '../../parser/visit'
import { ParseError } from '../../parser/errors'
import { stringLiteralValue } from '../literals'

/**
 * 字符串字面量（单 / 双引号，无转义时的朴素形态）；返回其值，非字面量返回 null。
 * 本模块只做**形态**校验（这个位置写的是不是个字符串），故朴素判据够用；凡是要拿到实参**的值**去做
 * 运行期同款处理的地方，用 analyze/literals.ts 的 stringLiteralValue（它还原转义、与 evalArg 同构）。
 */
function stringLiteral(raw: string): string | null {
  const s = raw.trim()
  const m = /^'([^'\\]*)'$|^"([^"\\]*)"$/.exec(s)
  if (!m) return null
  return m[1] ?? m[2] ?? ''
}

/** 数字字面量（整数 / 小数，可带正负号）。 */
const NUMBER_LITERAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/
/** 非数字的其它字面量（字符串 / 布尔 / null）——这些写在期待数字的位置就是笔误，可静态拦。 */
const NON_NUMBER_LITERAL = /^(?:'[^']*'|"[^"]*"|`[^`]*`|true|false|null)$/
/** 非字符串的字面量（数字 / 布尔 / null / undefined）——写在期待字符串的位置就是笔误。 */
const NON_STRING_LITERAL = /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)|true|false|null|undefined)$/

/**
 * 期待「非负毫秒数」的参数是否可静态判负。
 * 返回 'ok'（合法字面量）/ 'bad'（字面量但非非负数字）/ 'dynamic'（表达式，留待运行期兜底）。
 */
function checkMillis(raw: string): 'ok' | 'bad' | 'dynamic' {
  const s = raw.trim()
  if (NUMBER_LITERAL.test(s)) return Number(s) >= 0 ? 'ok' : 'bad'
  if (NON_NUMBER_LITERAL.test(s)) return 'bad'
  return 'dynamic'
}

/**
 * 未知 @命令 + 需约束元数或字面量形状的内置命令特判。
 * 变量存在性不在本模块：命令实参由 collectFragments 作 expr 片段收集，`@panel` 的模板实参若是字符串
 * 字面量则连同串内 `{插值}` 一并收集，两者都经 checkVariables 报 undeclared-var。
 */
export function checkCommands(files: ProjectFile[]): Diagnostic[] {
  const out: Diagnostic[] = []
  const walk = (block: ContentBlock, file: string) =>
    visitBlockTree<void>(block, undefined, {
      element: (el) => {
        if (el.kind !== 'command') return
        if (!COMMAND_NAMES.has(el.name)) {
          out.push({ severity: 'error', code: 'unknown-command', message: `未知命令：@${el.name}`, file, line: el.line })
         } else if (['storage_get','storage_set','storage_remove'].includes(el.name)) {
          const argc=el.name==='storage_remove'?1:2
          if(el.args.length!==argc)out.push({severity:'error',code:'storage-arity',message:`@${el.name} 需要 ${argc} 个参数`,file,line:el.line})
        } else if (el.name === 'bg_show') {
          // treatment 允许表达式，非法值运行期回落 theme；这里只锁住公开的一至二参签名。
          if (el.args.length < 1 || el.args.length > 2) {
            out.push({ severity: 'error', code: 'bg-show-arity', message: `@bg_show 需要 1 或 2 个参数（图片 [, 处理方式]）`, file, line: el.line })
          }
        } else if (el.name === 'input') {
          // @input(变量名 [, 提示])：第一参是左值（变量名，裸标识符），是规则的显式例外（其它命令参数皆右值表达式）。
          // 参数个数 1–2；arg0 须为裸标识符。变量「已声明」由 checkVariables 覆盖——命令 args 经
          // collectFragments 作 expr 引用收集，未声明变量会另报 undeclared-var，故此处不重复查符号表。
          if (el.args.length < 1 || el.args.length > 2) {
            out.push({ severity: 'error', code: 'input-arity', message: `@input 需要 1 或 2 个参数（变量名 [, 提示]）`, file, line: el.line })
          } else if (!ASCII_IDENT.test(el.args[0]!)) {
            out.push({ severity: 'error', code: 'input-target', message: `@input 第一个参数必须是变量名（裸标识符）`, file, line: el.line })
          } else if (BUILTINS.has(el.args[0]!)) {
            // @input(random) 会把内置函数名当变量写入 → 破坏该 Story 的内置函数（同 A7 赋值）。
            out.push({ severity: 'error', code: 'input-target-builtin', message: `@input 的目标变量名不能是内置函数名：「${el.args[0]}」`, file, line: el.line })
          }
        } else if (el.name === 'sleep') {
          // @sleep(毫秒)：恰 1 参；字面量须为非负数字（写错当场报），表达式参不拦——
          // 运行期由 player 兜底（非数 / 负按 0 处理并 warn）。
          if (el.args.length !== 1) {
            out.push({ severity: 'error', code: 'sleep-arity', message: `@sleep 需要 1 个参数（毫秒）`, file, line: el.line })
          } else if (checkMillis(el.args[0]!) === 'bad') {
            out.push({ severity: 'error', code: 'sleep-duration', message: `@sleep 的时长必须是非负毫秒数：「${el.args[0]!.trim()}」`, file, line: el.line })
          }
        } else if (el.name === 'panel') {
          // @panel(槽位, 模板)：恰 2 参；槽位**须字符串字面量**且在三槽之内（引擎据此登记，不能运行期才知道）；
          // 模板为字面量时须是字符串（写成数字 / 布尔是笔误），表达式参不拦。
          if (el.args.length !== 2) {
            out.push({ severity: 'error', code: 'panel-arity', message: `@panel 需要 2 个参数（槽位, 模板）`, file, line: el.line })
          } else {
            const slot = stringLiteral(el.args[0]!)
            if (slot === null) {
              out.push({ severity: 'error', code: 'panel-slot', message: `@panel 的槽位必须是字符串字面量（${PANEL_SLOTS.map((s) => `"${s}"`).join(' / ')}）`, file, line: el.line })
            } else if (!(PANEL_SLOTS as readonly string[]).includes(slot)) {
              out.push({ severity: 'error', code: 'panel-slot', message: `未知的面板槽位「${slot}」，只能是 ${PANEL_SLOTS.map((s) => `"${s}"`).join(' / ')}`, file, line: el.line })
            }
            const tpl = el.args[1]!.trim()
            if (stringLiteral(el.args[1]!) === null && NON_STRING_LITERAL.test(tpl)) {
              out.push({ severity: 'error', code: 'panel-template', message: `@panel 的模板必须是字符串：「${tpl}」`, file, line: el.line })
            } else {
              // 模板串**在运行期会被当成 Kin 内容再扫一遍**（插值 + 富文本）：未闭合的 `{` 到那时才抛、
              // 整篇停住，未闭合 / 错配的标签与非法的颜色 / 字号值则一路带进渲染。同样的文本写在正文里
              // 是 parse 期就报出来的、作者当场看得见——模板不该更宽松，故这里把两类都补齐。
              const src = stringLiteralValue(el.args[1]!)
              if (src !== null) {
                try {
                  // scanInline 的 line 入参即 el.line，故 issues 的行号与命令行号一致。
                  for (const iss of scanInline(src, 0, el.line, file).issues) {
                    // `<pause>` 在面板中无揭示流程、两档均忽略（parsePanelTemplate 剥掉 pauseBefore，
                    // 非法档位既不产 span 也不产边界），故 `<pause=abc>` 与 `<pause=500>` 在这里渲染
                    // 完全相同。拿一个运行期零影响的构造去阻断整篇编译，只会让作者改一处改完仍被忽略的东西。
                    if (iss.code === 'rich-bad-pause') continue
                    out.push({ severity: 'error', code: iss.code, message: iss.message, file, line: el.line })
                  }
                } catch (e) {
                  if (!(e instanceof ParseError)) throw e
                  out.push({ severity: 'error', code: 'panel-template', message: `@panel 的模板有误：${e.message}`, file, line: el.line })
                }
              }
            }
          }
        } else if (el.name === 'divider') {
          // @divider([类名])：0–1 参。唯一参数是类名，与 @img 第三参同规格——
          // **只对字面量做形态校验**，表达式参不拦（运行期由 player 兜底，与 @img / @sleep 同策略）。
          if (el.args.length > 1) {
            out.push({ severity: 'error', code: 'divider-arity', message: `@divider 需要 0 或 1 个参数（[类名]）`, file, line: el.line })
          } else if (el.args.length === 1) {
            const rawCls = el.args[0]!.trim()
            const cls = stringLiteral(el.args[0]!)
            if (cls !== null ? !validClass(cls) : NON_STRING_LITERAL.test(rawCls)) {
              out.push({ severity: 'error', code: 'divider-class', message: `@divider 的类名不合法：「${rawCls}」（只含 Unicode 字母数字与 _ -）`, file, line: el.line })
            }
          }
        } else if (el.name === 'img') {
          // @img(路径 [, 替代文字] [, 类名])：1–3 参。三个参数都是右值表达式，
          // **只对字面量做形态校验**，表达式参不拦（运行期由 player 兜底，与 @sleep 同策略）。
          if (el.args.length < 1 || el.args.length > 3) {
            out.push({ severity: 'error', code: 'img-arity', message: `@img 需要 1 到 3 个参数（路径 [, 替代文字] [, 类名]）`, file, line: el.line })
          } else {
            const rawSrc = el.args[0]!.trim()
            const src = stringLiteral(el.args[0]!)
            if (src !== null ? src.trim() === '' : NON_STRING_LITERAL.test(rawSrc)) {
              out.push({ severity: 'error', code: 'img-src', message: `@img 的路径必须是非空字符串：「${rawSrc}」`, file, line: el.line })
            }
            if (el.args.length >= 2) {
              const rawAlt = el.args[1]!.trim()
              if (stringLiteral(el.args[1]!) === null && NON_STRING_LITERAL.test(rawAlt)) {
                out.push({ severity: 'error', code: 'img-alt', message: `@img 的替代文字必须是字符串：「${rawAlt}」`, file, line: el.line })
              }
            }
            if (el.args.length === 3) {
              const rawCls = el.args[2]!.trim()
              const cls = stringLiteral(el.args[2]!)
              if (cls !== null ? !validClass(cls) : NON_STRING_LITERAL.test(rawCls)) {
                out.push({ severity: 'error', code: 'img-class', message: `@img 的类名不合法：「${rawCls}」（只含 Unicode 字母数字与 _ -）`, file, line: el.line })
              }
            }
          }
        }
      },
    })
  for (const file of files) {
    walk(file.preamble, file.path)
    for (const knot of file.knots) {
      walk(knot.body, file.path)
      for (const st of knot.stitches) walk(st.body, file.path)
    }
  }
  return out
}
