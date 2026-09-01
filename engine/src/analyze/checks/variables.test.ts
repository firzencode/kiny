import { describe, it, expect } from 'vitest'
import { parse } from '../../parser'
import { buildSymbolTable } from '../symbols'
import { checkVariables } from './variables'

const run = (...srcs: string[]) =>
  checkVariables(buildSymbolTable(srcs.map((s, i) => parse(s, `f${i}.kin`))))

describe('checkVariables', () => {
  it('正例：已声明变量、内置、标签、JS 全局零诊断', () => {
    const src = ['~ let gold = 10', '=== A ===', '* (greet) [嗨]', '你有{gold + Math.max(0,1)}金币 {greet}', '-> END'].join('\n')
    expect(run(src)).toEqual([])
  })
  it('未声明变量报 undeclared-var', () => {
    const ds = run('=== A ===\n你有{glod}金币\n-> END')
    expect(ds.map((d) => d.code)).toContain('undeclared-var')
  })
  it('节点局部变量在别的节点不可见', () => {
    const src = ['=== A ===', '~ let dice = 1', '-> END', '=== B ===', '{dice}', '-> END'].join('\n')
    expect(run(src).map((d) => d.code)).toContain('undeclared-var')
  })
  it('参数在本节点可见', () => {
    expect(run('=== 店(cat) ===\n{cat}\n-> END')).toEqual([])
  })
  it('跨文件全局重复声明报 duplicate-global', () => {
    const ds = run('~ let gold = 1\n=== A ===\n-> END', '~ let gold = 2\n=== B ===\n-> END')
    expect(ds.map((d) => d.code)).toContain('duplicate-global')
  })
  it('JS 片段写错报 js-syntax-error', () => {
    const ds = run('=== A ===\n你有{gold +}金币\n-> END')
    expect(ds.map((d) => d.code)).toContain('js-syntax-error')
  })
  it('JS 语法错误片段不额外报 undeclared-var', () => {
    const ds = run('=== A ===\n你有{gold +}金币\n-> END')
    expect(ds.every((d) => d.code !== 'undeclared-var')).toBe(true)
  })
  it('全局+局部同名不触发 duplicate-global', () => {
    const ds = run('~ let gold = 1\n=== A ===\n~ let gold = 0\n-> END')
    expect(ds.map((d) => d.code)).not.toContain('duplicate-global')
  })

  // T119 @panel 模板：模板串里的 {插值} 与正文 / 选项同等参与本检查。
  // 此前模板只作为一个 JS 字符串字面量参与分析，里头的变量名笔误零诊断、运行期静默渲染成空白。
  describe('@panel 模板插值', () => {
    it('模板引用未声明变量报 undeclared-var', () => {
      const ds = run('=== A ===\n@panel("left", "HP: {hp}")\n-> END')
      expect(ds.map((d) => d.code)).toContain('undeclared-var')
      expect(ds[0]!.message).toContain('hp')
    })
    it('诊断定位到 @panel 所在行', () => {
      const ds = run('~ let ok = 1\n=== A ===\n正文\n@panel("left", "{hp}")\n-> END')
      expect(ds).toHaveLength(1)
      expect(ds[0]!.line).toBe(4)
    })
    it('模板变量已声明：零诊断', () => {
      expect(run('~ let hp = 10\n=== A ===\n@panel("left", "HP: {hp}")\n-> END')).toEqual([])
    })
    it('大小写不符按未声明报（反馈者的原始症结：声明 HP、模板写 {hp}）', () => {
      const ds = run('~ let HP = 10\n=== A ===\n@panel("left", "HP: { hp }")\n-> END')
      expect(ds.map((d) => d.code)).toContain('undeclared-var')
    })
    // 面板模板登记后长期驻留、每个事件边界重估，而每进一个 knot 都会重建其局部作用域。引用宿主 knot
    // 局部变量 / 参数的模板，剧情离开该 knot 后重估就抛——但离开之前它确实正常工作（单节点作品、
    // 自循环、末节点都是正确写法），故这是 warning 而非 error：不拦编译，只把风险说清。
    it('模板引用宿主 knot 的局部变量：warning，不是 undeclared-var', () => {
      const src = ['=== A ===', '~ let dice = 1', '@panel("left", "{dice}")', '-> B', '=== B ===', '-> END'].join('\n')
      const ds = run(src)
      expect(ds).toHaveLength(1)
      expect(ds[0]!.code).toBe('panel-template-local-var')
      expect(ds[0]!.severity).toBe('warning')
      expect(ds[0]!.message).toContain('dice')
      expect(ds[0]!.message).toContain('A')
    })
    it('模板引用宿主 knot 的参数同样只是 warning', () => {
      const src = ['=== A(n) ===', '@panel("left", "第 {n} 回合")', '-> END'].join('\n')
      const ds = run(src)
      expect(ds.map((d) => d.code)).toEqual(['panel-template-local-var'])
      expect(ds[0]!.severity).toBe('warning')
    })
    it('单节点作品 / 末节点这类当前正确的写法不被拦下编译（只有 warning，无 error）', () => {
      const src = ['=== A ===', '~ let hp = 10', '@panel("left", "HP: {hp}")', '开始', '-> END'].join('\n')
      expect(run(src).some((d) => d.severity === 'error')).toBe(false)
    })
    it('模板引用别的节点的局部变量仍报 undeclared-var（那里确实看不见）', () => {
      const src = ['=== A ===', '~ let dice = 1', '-> END', '=== B ===', '@panel("left", "{dice}")', '-> END'].join('\n')
      expect(run(src).map((d) => d.code)).toContain('undeclared-var')
    })
    it('模板引用全局变量：零诊断（全局是模板跨节点唯一稳定可见的作用域）', () => {
      const src = ['~ let dice = 1', '=== A ===', '@panel("left", "{dice}")', '-> B', '=== B ===', '-> END'].join('\n')
      expect(run(src)).toEqual([])
    })
    it('节点局部遮蔽同名全局时不报 warning（离开后读到那个全局，不会抛）', () => {
      const src = ['~ let hp = 1', '=== A ===', '~ let hp = 2', '@panel("left", "{hp}")', '-> B', '=== B ===', '-> END'].join('\n')
      expect(run(src)).toEqual([])
    })
    it('正文里引用节点局部变量不受影响（只有面板模板长驻）', () => {
      const src = ['=== A ===', '~ let dice = 1', '掷出 {dice}', '-> B', '=== B ===', '-> END'].join('\n')
      expect(run(src)).toEqual([])
    })
    it('模板为表达式参时不展开、也不误报（静态展不开）', () => {
      expect(run('~ let tpl = "x"\n=== A ===\n@panel("left", tpl)\n-> END')).toEqual([])
      // 串里含未声明的 {hpp}，但整体是表达式——不展开就不该报它。
      expect(run('~ let tpl = "x"\n=== A ===\n@panel("left", "HP: {hpp}" + tpl)\n-> END')).toEqual([])
    })
    // 展开只认字符串字面量这条判据是必需的：JS 表达式里的 `{}`（对象字面量 / 箭头函数体）
    // 不是 Kin 插值，当成插值扫会在完全正确的代码上报 undeclared-var / js-syntax-error。
    it('表达式参里的 JS 对象字面量不被当成 Kin 插值', () => {
      const src = '~ let fmt = (o) => o.t\n=== A ===\n@panel("left", fmt({ t: "x" }))\n-> END'
      expect(run(src)).toEqual([])
    })
    it('模板里未闭合的 { 不使分析崩溃（形态错误由 checkCommands 报）', () => {
      expect(() => run('=== A ===\n@panel("left", "HP: {hp")\n-> END')).not.toThrow()
    })
    // 取模板值必须还原转义，否则带 \n 的多行状态栏——面板最常见的写法——整条漏检。
    it('含转义的模板照常展开：\\n 分隔的多行状态栏里的笔误报 undeclared-var', () => {
      const ds = run('~ let hp = 1\n=== A ===\n@panel("left", "HP: {hp}\\nSAN: {sanity}")\n-> END')
      expect(ds.map((d) => d.code)).toContain('undeclared-var')
      expect(ds[0]!.message).toContain('sanity')
    })
    it('含转义引号的模板照常展开', () => {
      const ds = run('=== A ===\n@panel("left", "\\"备注\\"：{note}")\n-> END')
      expect(ds.map((d) => d.code)).toContain('undeclared-var')
    })
    it('反引号模板不展开（不是字符串字面量，静态展不开，运行期兜底）', () => {
      expect(run('=== A ===\n@panel("left", `HP: {hp}`)\n-> END')).toEqual([])
    })
    // 反向用例：@if / @else 分支体内的 @panel 是完全正确且常用的写法（面板每次执行到即整体重登记），
    // 变量都已声明时必须零诊断——静态侧不得因「@panel 在分支里」而开火。
    it('@panel 写在 @if / @else 分支体内、变量均已声明：零诊断', () => {
      const src = [
        '~ let at_home = true',
        '~ let hp = 10',
        '~ let san = 5',
        '=== 状态检查 ===',
        '@if {at_home}',
        '> @panel("left", "HP: {hp}")',
        '@else',
        '> @panel("left", "HP: {hp} SAN: {san}")',
        '-> END',
      ].join('\n')
      expect(run(src)).toEqual([])
    })
  })

  // A7：给内置函数赋值破坏该 Story 的内置函数（B 是实例级共享层）。
  it('给内置函数赋值报 assign-builtin', () => {
    expect(run('~ random = 5\n=== A ===\n-> END').map((d) => d.code)).toContain('assign-builtin')
  })
  it('自增内置函数也报 assign-builtin', () => {
    expect(run('~ random++\n=== A ===\n-> END').map((d) => d.code)).toContain('assign-builtin')
  })
  it('给普通变量赋值不报 assign-builtin', () => {
    const ds = run('~ let g = 0\n=== A ===\n~ g = 5\n-> END')
    expect(ds.map((d) => d.code)).not.toContain('assign-builtin')
  })

  // $nodes 保留名：可引用，但声明 / 赋值均报 error。
  it('引用 $nodes 不报 undeclared-var', () => {
    expect(run('=== A ===\n{Object.keys($nodes).length}\n-> END')).toEqual([])
  })
  it('给 $nodes 赋值报 reserved-name', () => {
    expect(run('~ $nodes = 5\n=== A ===\n-> END').map((d) => d.code)).toContain('reserved-name')
  })
  it('顶层声明 $nodes 报 reserved-name', () => {
    expect(run('~ let $nodes = 1\n=== A ===\n-> END').map((d) => d.code)).toContain('reserved-name')
  })
})
