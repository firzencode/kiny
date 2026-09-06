import { describe, expect, it } from 'vitest'
import { COMMAND_CATALOG } from '@kiny/engine'
import { commandByName, defaultFavoriteCommandNames, filterCommands } from './catalog'

describe('命令目录投影', () => {
  it('空查询保持 engine 目录顺序', () => {
    expect(filterCommands('')).toEqual(COMMAND_CATALOG)
  })

  it('按名称、签名、中文用途搜索，ASCII 大小写不敏感', () => {
    expect(filterCommands('BGM_PLAY').map((command) => command.name)).toContain('bgm_play')
    expect(filterCommands('treatment').map((command) => command.name)).toEqual(['bg_show'])
    expect(filterCommands('不可跳过').map((command) => command.name)).toEqual(['sleep'])
    expect(filterCommands('绝无此命令')).toEqual([])
  })

  it('安全查找忽略未知名称', () => {
    expect(commandByName('clear')?.name).toBe('clear')
    expect(commandByName('unknown')).toBeNull()
  })

  it('默认常用项只从 rank 投影', () => {
    expect(defaultFavoriteCommandNames()).toEqual(['bg_show', 'bgm_play', 'sfx', 'img', 'clear', 'sleep'])
  })
})
