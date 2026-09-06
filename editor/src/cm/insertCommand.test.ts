import { describe, expect, it } from 'vitest'
import { COMMAND_CATALOG } from '@kiny/engine'
import { planCommandInsertion } from './insertCommand'

const clear = COMMAND_CATALOG.find((command) => command.name === 'clear')!
const bgShow = COMMAND_CATALOG.find((command) => command.name === 'bg_show')!

describe('planCommandInsertion', () => {
  it.each([
    ['空文档', '', 0, 0, '@clear()'],
    ['空行复用', '前文\n\n后文', 3, 3, '前文\n@clear()\n后文'],
    ['正文中间', '前文后文', 2, 2, '前文\n@clear()\n后文'],
    ['行首', '前文\n后文', 3, 3, '前文\n@clear()\n后文'],
    ['行尾', '前文\n后文', 2, 2, '前文\n@clear()\n后文'],
    ['整行选区替换', '前文\n旧\n后文', 3, 4, '前文\n@clear()\n后文'],
    ['文档首已有换行', '\n后文', 0, 0, '@clear()\n后文'],
    ['文档尾已有换行', '前文\n', 3, 3, '前文\n@clear()'],
  ])('%s 只补最少换行', (_label, doc, from, to, expected) => {
    const plan = planCommandInsertion(doc, { from, to }, clear)
    expect(doc.slice(0, from) + plan.insert + doc.slice(to)).toBe(expected)
    expect(plan.selection).toEqual({ anchor: from + plan.insert.indexOf(clear.template) + clear.template.length })
  })

  it('有参数模板精确选中 descriptor 的首编辑区间', () => {
    const plan = planCommandInsertion('前文后文', { from: 2, to: 2 }, bgShow)
    const templateFrom = 2 + plan.insert.indexOf(bgShow.template)
    expect(plan.selection).toEqual({
      anchor: templateFrom + bgShow.firstEdit!.from,
      head: templateFrom + bgShow.firstEdit!.to,
    })
  })
})
