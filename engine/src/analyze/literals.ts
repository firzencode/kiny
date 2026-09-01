import { parse as acornParse } from 'acorn'
import type { AstNode } from '../js-ast'

/**
 * 表达式整体是否为单个字符串字面量；是则返回**其值**（转义已还原），否则 null（语法错也 null，交 js-syntax-error）。
 *
 * 返回的正是运行期 `String(evalArg(...))` 会得到的那个字符串，故凡是「静态侧要拿实参的值去做运行期同款
 * 处理」的地方（跳转目标、`@panel` 模板再扫成 Kin 内容）都须用它，而不是取引号之间的源码原文——
 * 后者遇到任何转义（`"a\nb"`）都与运行期分叉。模板字符串（反引号）不是 Literal，恒返回 null。
 */
export function stringLiteralValue(code: string): string | null {
  let program: AstNode
  try {
    program = acornParse(`(${code})`, { ecmaVersion: 'latest' }) as AstNode
  } catch {
    return null
  }
  const stmt = program.body[0]
  if (!stmt || stmt.type !== 'ExpressionStatement') return null
  const e = stmt.expression
  return e.type === 'Literal' && typeof e.value === 'string' ? e.value : null
}
