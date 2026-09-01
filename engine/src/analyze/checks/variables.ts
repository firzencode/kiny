import type { Diagnostic, SymbolTable, Scope } from '../types'
import { BUILTINS, JS_GLOBALS, RESERVED_NAMES } from '../constants'

/** 未声明变量 + 跨文件全局重复声明 + JS 片段语法错误。 */
export function checkVariables(table: SymbolTable): Diagnostic[] {
  const out: Diagnostic[] = []

  // 保留名（$nodes）：声明即报——它是引擎注入的只读节点表，覆盖声明会遮蔽内置。
  for (const d of table.declarations) {
    if (RESERVED_NAMES.has(d.name)) {
      out.push({ severity: 'error', code: 'reserved-name', message: `「${d.name}」是引擎保留名，不能声明或赋值`, file: d.file, line: d.line })
    }
  }

  // duplicate-global：global 作用域声明名出现多次
  const seenGlobal = new Set<string>()
  for (const d of table.declarations) {
    if (d.scope.kind !== 'global') continue
    if (seenGlobal.has(d.name)) {
      out.push({ severity: 'error', code: 'duplicate-global', message: `全局变量/函数重复声明：「${d.name}」`, file: d.file, line: d.line })
    } else {
      seenGlobal.add(d.name)
    }
  }

  const allowedFor = (scope: Scope): Set<string> => {
    const set = new Set<string>([...table.globals, ...BUILTINS, ...RESERVED_NAMES, ...table.labelSet, ...JS_GLOBALS])
    if (scope.kind === 'knot') for (const n of table.locals.get(scope.name) ?? []) set.add(n)
    return set
  }

  for (const frag of table.fragments) {
    if (frag.syntaxError !== null) {
      out.push({ severity: 'error', code: 'js-syntax-error', message: `JS 片段语法错误：${frag.syntaxError}`, file: frag.file, line: frag.line })
      continue
    }
    const allowed = allowedFor(frag.scope)
    for (const ref of frag.references) {
      if (!allowed.has(ref)) {
        out.push({ severity: 'error', code: 'undeclared-var', message: `引用未声明的变量：「${ref}」`, file: frag.file, line: frag.line })
      } else if (frag.panelTemplate === true && frag.scope.kind === 'knot' && !table.globals.has(ref) && (table.locals.get(frag.scope.name)?.has(ref) ?? false)) {
        // 面板模板登记后长期驻留，每个事件边界重估，而每进一个节点都会重建其局部作用域——
        // 引用节点局部变量 / 参数的模板，剧情离开该节点后重估就抛。**只在没有同名全局时报**：
        // 有同名全局则离开后读到的是那个全局，不会抛（值变不变是作者自己的选择，不在此置喙）。
        // warning 而非 error：未离开该节点前（单节点作品、自循环、末节点）这写法确实正常工作，
        // 拦下整篇编译是拿作者能跑的作品去赌一个尚未发生的风险。
        out.push({
          severity: 'warning',
          code: 'panel-template-local-var',
          message: `面板模板长驻并在每个事件边界重估，而「${ref}」是节点「${frag.scope.name}」的局部变量：剧情离开该节点后重估会抛「${ref} is not defined」；若别的节点恰好也声明了同名局部，则会静默读到那一个。改用全局变量可避免两者。`,
          file: frag.file,
          line: frag.line,
        })
      }
    }
    // 给内置函数赋值（`~ random = 5` / `random++`）→ error：B 是实例级共享层，一次手滑
    // 赋值会永久破坏该 Story 的内置函数，运行期在远处炸「random is not a function」（A7）。
    for (const name of frag.assigns) {
      if (BUILTINS.has(name)) {
        out.push({ severity: 'error', code: 'assign-builtin', message: `不能给内置函数赋值：「${name}」`, file: frag.file, line: frag.line })
      }
      if (RESERVED_NAMES.has(name)) {
        out.push({ severity: 'error', code: 'reserved-name', message: `「${name}」是引擎保留名，不能声明或赋值`, file: frag.file, line: frag.line })
      }
    }
  }
  return out
}
