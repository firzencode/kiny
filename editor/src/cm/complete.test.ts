import { describe, it, expect } from 'vitest'
import { COMMAND_CATALOG, COMMAND_NAMES as ENGINE_COMMAND_NAMES } from '@kiny/engine'
import { matchCommand, matchDivert, matchVariable, currentKnotAt, variablesInScope, COMMAND_NAMES, commandCompletionOptions } from './complete'

describe('matchCommand（@命令补全）', () => {
  // 补全清单派生自 engine，不手抄。这条锁住派生链通畅——其余用例都是拿清单和自己比，
  // 若有人改回手抄副本、又漏了新命令，只有这里会红。
  it('命令清单派生自 engine，新增命令自动进补全', () => {
    expect(COMMAND_NAMES).toEqual([...ENGINE_COMMAND_NAMES])
    expect(COMMAND_NAMES).toContain('divider')
  })
  it('@ 后空前缀：全部命令名、backup 0', () => {
    const m = matchCommand('@')!
    expect(m.options).toEqual(COMMAND_NAMES)
    expect(m.backup).toBe(0)
  })
  it('候选展示目录签名与用途，但 apply 仍只补命令名', () => {
    expect(commandCompletionOptions()).toEqual(COMMAND_CATALOG.map((command) => ({
      label: command.name,
      type: 'keyword',
      detail: command.signature,
      info: command.description,
      apply: command.name,
    })))
  })
  it('@bgm_ 部分前缀：backup = 前缀长', () => {
    expect(matchCommand('@bgm_')!.backup).toBe(4)
  })
  it('行内 @ 也触发（命令可在正文后）', () => {
    expect(matchCommand('正文 @bg')!.backup).toBe(2)
  })
  it('非 @ 上下文返回 null', () => {
    expect(matchCommand('普通文字')).toBeNull()
  })
})

describe('matchDivert（跳转目标补全）', () => {
  const knots = ['开场', '码头', '酒馆']
  const stitchesOf = (k: string) => (k === '码头' ? ['北岸', '南岸'] : [])

  it('-> 后空前缀：全部节点名', () => {
    const m = matchDivert('-> ', knots, stitchesOf)!
    expect(m.options).toEqual(knots)
    expect(m.backup).toBe(0)
  })
  it('-> 节点前缀：backup = 前缀长', () => {
    expect(matchDivert('-> 码', knots, stitchesOf)!.backup).toBe(1)
  })
  it('节点.子节点：补该节点的子节点、backup = 子节点前缀长', () => {
    const m = matchDivert('-> 码头.北', knots, stitchesOf)!
    expect(m.options).toEqual(['北岸', '南岸'])
    expect(m.backup).toBe(1)
  })
  it('选项内的 -> 也触发', () => {
    expect(matchDivert('* 去码头 -> 码头', knots, stitchesOf)!.options).toEqual(knots)
  })
  it('无 -> 返回 null', () => {
    expect(matchDivert('普通正文', knots, stitchesOf)).toBeNull()
  })
})

describe('matchVariable（变量补全）', () => {
  const vars = ['gold', 'name', 'flag']
  it('逻辑行 ~ 触发', () => {
    expect(matchVariable('~ gold = ', vars)).not.toBeNull()
  })
  it('未闭合插值 { 内触发', () => {
    const m = matchVariable('你有 {go', vars)!
    expect(m.options).toEqual(vars)
    expect(m.backup).toBe(2)
  })
  it('插值已闭合后不触发', () => {
    expect(matchVariable('你有 {gold} 金币 ', vars)).toBeNull()
  })
  it('普通正文不触发', () => {
    expect(matchVariable('普通正文 na', vars)).toBeNull()
  })
})

describe('currentKnotAt（光标所在节点）', () => {
  const src = ['=== 开场 ===', '正文', '=== 码头 ===', '正文2', '正文3'].join('\n')
  it('落在第 2 行 → 开场', () => {
    expect(currentKnotAt(src, 2)).toBe('开场')
  })
  it('落在第 5 行 → 码头', () => {
    expect(currentKnotAt(src, 5)).toBe('码头')
  })
  it('节点头之前（第 1 行之上不存在，preamble 返回 null）', () => {
    expect(currentKnotAt('~ let g = 0\n=== A ===', 1)).toBeNull()
  })
})

describe('currentKnotAt —— 带参节点', () => {
  /**
   * 名字必须是引擎认得的那个（`商店`，不带签名）。这个函数的返回值直接拿去查
   * `prog.locals` / `prog.stitches`，带上 `(cat, off)` 就永远查不到——表现为在带参节点里
   * 写代码时，该节点的局部变量与参数全都补全不出来，且没有任何提示。
   */
  it('返回剥掉参数签名的节点名', () => {
    const src = ['=== 商店(cat, off) ===', '正文'].join('\n')
    expect(currentKnotAt(src, 2)).toBe('商店')
  })

  it('作用域查表因此能命中：locals 按剥过签名的名字存', () => {
    const prog = {
      globals: new Set(['金币']),
      locals: new Map([['商店', new Set(['折扣'])]]),
    } as unknown as Parameters<typeof variablesInScope>[0]
    const knot = currentKnotAt('=== 商店(cat, off) ===\n~ let 折扣 = 1', 2)
    expect(variablesInScope(prog, knot)).toEqual(expect.arrayContaining(['金币', '折扣']))
  })
})
