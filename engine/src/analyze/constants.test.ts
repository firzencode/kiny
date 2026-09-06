import { describe, it, expect } from 'vitest'
import { BUILTINS, COMMAND_CATALOG, COMMAND_NAMES, JS_GLOBALS, ASCII_IDENT } from './constants'
import { parse } from '../parser'
import { checkCommands } from './checks/commands'

describe('constants', () => {
  it('保留字与命令目录可用', () => {
    expect(BUILTINS.size).toBe(8)
    expect(JS_GLOBALS.has('Math')).toBe(true)
    expect(COMMAND_NAMES.has('bg_show')).toBe(true)
    expect(COMMAND_NAMES.has('sfx')).toBe(true)
    expect(COMMAND_NAMES.has('clear')).toBe(true)
    expect(COMMAND_NAMES.has('step_mode')).toBe(true)
    expect(COMMAND_NAMES.has('text_speed')).toBe(true)
    expect(COMMAND_NAMES.has('text_fade')).toBe(true)
    expect(COMMAND_NAMES.has('scroll_mode')).toBe(true)
    expect(COMMAND_NAMES.has('input')).toBe(true)
    expect(COMMAND_NAMES.has('sleep')).toBe(true)
    expect(COMMAND_NAMES.has('panel')).toBe(true)
    expect(COMMAND_NAMES.has('img')).toBe(true)
    expect(COMMAND_NAMES.has('divider')).toBe(true)
  })

  it('命令名由结构化目录单向派生，目录名称唯一且合法', () => {
    const names = COMMAND_CATALOG.map((command) => command.name)
    expect([...COMMAND_NAMES]).toEqual(names)
    expect(new Set(names).size).toBe(names.length)
    expect(names.every((name) => ASCII_IDENT.test(name))).toBe(true)
  })

  it('每个 descriptor 都有完整展示信息、合法模板和有效首编辑区间', () => {
    for (const command of COMMAND_CATALOG) {
      expect(command.description.trim()).not.toBe('')
      expect(command.signature).toMatch(new RegExp(`^@${command.name}\\(`))
      expect(command.template).toMatch(new RegExp(`^@${command.name}\\(`))
      expect(command.template.endsWith(')')).toBe(true)
      if (command.firstEdit === null) continue
      expect(command.firstEdit.from).toBeGreaterThanOrEqual(0)
      expect(command.firstEdit.to).toBeGreaterThan(command.firstEdit.from)
      expect(command.firstEdit.to).toBeLessThanOrEqual(command.template.length)
      expect(command.template.slice(command.firstEdit.from, command.firstEdit.to).trim()).not.toBe('')
    }
  })

  it('默认常用顺序由目录 rank 唯一表达', () => {
    const favorites = COMMAND_CATALOG
      .filter((command) => command.defaultFavoriteRank !== undefined)
      .sort((a, b) => a.defaultFavoriteRank! - b.defaultFavoriteRank!)
    expect(favorites.map((command) => command.defaultFavoriteRank)).toEqual([1, 2, 3, 4, 5, 6])
    expect(favorites.map((command) => command.name)).toEqual([
      'bg_show', 'bgm_play', 'sfx', 'img', 'clear', 'sleep',
    ])
  })

  it('每个插入模板都能解析且通过对应命令形态校验', () => {
    for (const command of COMMAND_CATALOG) {
      const file = parse(`=== A ===\n${command.template}\n-> END`, 'template.kin')
      expect(checkCommands([file]), command.name).toEqual([])
    }
  })
  it('ASCII_IDENT 接受英文标识符、拒绝中文', () => {
    expect(ASCII_IDENT.test('gold')).toBe(true)
    expect(ASCII_IDENT.test('player_hp')).toBe(true)
    expect(ASCII_IDENT.test('金币')).toBe(false)
    expect(ASCII_IDENT.test('1x')).toBe(false)
  })
})
