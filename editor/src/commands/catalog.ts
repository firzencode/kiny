import { COMMAND_CATALOG, type KinCommandDescriptor } from '@kiny/engine'

const BY_NAME = new Map(COMMAND_CATALOG.map((command) => [command.name, command]))

/** 未知名称安全失败，不把设置值变成任意源码模板。 */
export function commandByName(name: string): KinCommandDescriptor | null {
  return BY_NAME.get(name) ?? null
}

/** 空查询保留目录顺序；ASCII 字段大小写不敏感，中文自然按原文包含匹配。 */
export function filterCommands(query: string): readonly KinCommandDescriptor[] {
  const needle = query.trim().toLocaleLowerCase('en-US')
  if (needle === '') return COMMAND_CATALOG
  return COMMAND_CATALOG.filter((command) =>
    `${command.name}\n${command.signature}\n${command.description}`.toLocaleLowerCase('en-US').includes(needle),
  )
}

/** 默认常用项由 engine rank 投影；返回新数组，调用方可安全调整。 */
export function defaultFavoriteCommandNames(): string[] {
  return COMMAND_CATALOG
    .filter((command) => command.defaultFavoriteRank !== undefined)
    .slice()
    .sort((a, b) => a.defaultFavoriteRank! - b.defaultFavoriteRank!)
    .map((command) => command.name)
}
