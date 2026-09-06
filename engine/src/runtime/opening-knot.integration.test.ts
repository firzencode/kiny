import { plainText } from './spans'
import { describe, it, expect } from 'vitest'
import { parse } from '../parser'
import { analyze, openingKnotName, resolveStart } from '../analyze'
import { KIN_SPEC_SECTION_14 } from '../_test-helpers/spec-example'
import { createStory } from './index'

describe('runtime 开场 knot 集成 —— §14 经入口解析贯通', () => {
  it('真实完整示例从开场 knot 起跑并抵达第一组选项', () => {
    const result = analyze([parse(KIN_SPEC_SECTION_14, 'main.kin')])
    expect(result.diagnostics).toEqual([])
    expect(result.program).not.toBeNull()
    const start = resolveStart(result.program!, 'main.kin')
    expect(start).toBe(openingKnotName('main.kin'))
    const s = createStory(result.program!, { start: start! })
    const commands: string[] = []
    const texts: string[] = []

    while (s.canContinue) {
      const e = s.continue()
      if (e.kind === 'command') commands.push(`${e.name}(${e.args.map(String).join(',')})`)
      if (e.kind === 'text') texts.push(plainText(e.spans))
    }

    expect(commands.slice(0, 2)).toEqual([
      'bg_show(assets/harbor_fog.jpg)',
      'bgm_play(assets/ambient_fog.mp3)',
    ])
    expect(texts).toContain('末班蒸汽船把你卸在雾港的栈桥上，锅炉的余温还贴在背后，转眼就被夜雾吞了。')
    expect(s.currentChoices.map((choice) => plainText(choice.spans))).toEqual([
      '摊开随身的地图',
      '翻开那本简易魔法手册',
      '收好东西，推开锈锚酒馆的门',
    ])
  })
})
