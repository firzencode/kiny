export const MACOS_APPS = Object.freeze(['editor', 'reader'])
const VERSION_RE = /^\d+\.\d+\.\d+$/

function assertApp(app) {
  if (!MACOS_APPS.includes(app)) throw new Error(`未知 macOS 应用 ${app}；应为 editor / reader`)
}

function assertVersion(version) {
  if (!VERSION_RE.test(version)) throw new Error(`版本必须是 x.y.z：${version}`)
}

export function macosAssetName(app, version) {
  assertApp(app)
  assertVersion(version)
  return `kiny-${app}_${version}_aarch64.dmg`
}

export function expectedMacosAssets(version) {
  return MACOS_APPS.map((app) => ({ app, name: macosAssetName(app, version) }))
}

export function planMacosSupplement(version, remoteNames) {
  const expected = expectedMacosAssets(version)
  const missingByRemote = Object.fromEntries(['gitee', 'github'].map((remote) => {
    const existing = new Set(remoteNames[remote] ?? [])
    return [remote, expected.filter(({ name }) => !existing.has(name)).map(({ name }) => name)]
  }))
  const missing = new Set([...missingByRemote.gitee, ...missingByRemote.github])
  return {
    expected,
    missingByRemote,
    appsToBuild: expected.filter(({ name }) => missing.has(name)).map(({ app }) => app),
    complete: missing.size === 0,
  }
}

export function selectCurrentDmg(files, app, version) {
  const expected = macosAssetName(app, version)
  const matches = files.filter((file) => file.endsWith('.dmg') && file.includes(`_${version}_`))
  if (matches.length !== 1) throw new Error(`${app} 当前版本 DMG 应恰好一个，实际 ${matches.length}`)
  if (matches[0] !== expected) throw new Error(`${app} DMG 名称不符合契约：${matches[0]}`)
  return matches[0]
}

export function assertArm64Architecture(output) {
  const architectures = output.trim().split(/\s+/).filter(Boolean)
  if (architectures.length !== 1 || architectures[0] !== 'arm64') {
    throw new Error(`macOS 应用必须仅 arm64，实际：${architectures.join(' ')}`)
  }
}

export function assertAdhocSignature(output) {
  if (!/(?:^|\n)Signature=adhoc(?:\n|$)/.test(output)) {
    throw new Error('macOS 应用未使用 ad-hoc 签名')
  }
}
