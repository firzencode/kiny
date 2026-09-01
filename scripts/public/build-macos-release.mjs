import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { arch, platform } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  MACOS_APPS,
  assertAdhocSignature,
  assertArm64Architecture,
  macosAssetName,
  selectCurrentDmg,
} from './macos-release.mjs'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const version = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
const requested = process.argv.slice(2)
const apps = requested.length ? requested : MACOS_APPS

if (platform() !== 'darwin' || arch() !== 'arm64') {
  throw new Error(`release:macos 仅支持 darwin/arm64；当前 ${platform()}/${arch()}`)
}
for (const app of apps) {
  if (!MACOS_APPS.includes(app)) throw new Error(`未知应用：${app}`)
}

const outDir = join(repoRoot, 'output', 'macos-arm64')
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
execFileSync('npm', ['run', 'build:core'], { cwd: repoRoot, stdio: 'inherit' })

for (const app of apps) {
  execFileSync('npm', [
    '--prefix', app, 'run', 'tauri', 'build', '--',
    '--bundles', 'app,dmg', '--target', 'aarch64-apple-darwin',
  ], { cwd: repoRoot, stdio: 'inherit', env: { ...process.env, CI: 'true' } })

  const bundleRoot = join(repoRoot, app, 'src-tauri', 'target', 'aarch64-apple-darwin', 'release', 'bundle')
  const appBundle = join(bundleRoot, 'macos', `kiny-${app}.app`)
  const executable = join(appBundle, 'Contents', 'MacOS', `kiny-${app}`)
  assertArm64Architecture(execFileSync('lipo', ['-archs', executable], { encoding: 'utf8' }))
  execFileSync('codesign', ['--verify', '--deep', '--strict', appBundle], { stdio: 'inherit' })
  const signature = spawnSync('codesign', ['-dv', '--verbose=4', appBundle], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (signature.status !== 0) {
    throw new Error(`codesign 读取签名失败：${signature.stderr || signature.stdout}`)
  }
  assertAdhocSignature(`${signature.stdout}\n${signature.stderr}`)

  const dmgDir = join(bundleRoot, 'dmg')
  const sourceName = selectCurrentDmg(readdirSync(dmgDir), app, version)
  const destination = join(outDir, macosAssetName(app, version))
  cpSync(join(dmgDir, sourceName), destination)
  execFileSync('hdiutil', ['verify', destination], { stdio: 'inherit' })
  if (!existsSync(destination) || statSync(destination).size === 0) throw new Error(`DMG 为空：${destination}`)
}
