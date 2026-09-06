import { describe, expect, it } from 'vitest'
import { getCommand, rebindableCommands } from './registry'

describe('快捷键注册表 · Kin 命令面板', () => {
  it('以 global 可重绑命令登记默认 Mod+Shift+P', () => {
    expect(getCommand('insertKinCommand')).toMatchObject({
      label: '插入 Kin 命令',
      category: '编辑',
      defaultKeys: 'Mod+Shift+P',
      scope: 'global',
    })
    expect(rebindableCommands().map((command) => command.id)).toContain('insertKinCommand')
  })
})
