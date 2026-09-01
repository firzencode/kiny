import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  macosAssetName,
  expectedMacosAssets,
  planMacosSupplement,
} from './macos-release.mjs'

const root = resolve(import.meta.dirname, '..', '..')
const macosBuilder = readFileSync(resolve(root, 'scripts/public/build-macos-release.mjs'), 'utf8')

test('macOS builder keeps the app bundle while creating the DMG', () => {
  assert.match(macosBuilder, /'--bundles', 'app,dmg'/)
})

test('macOS builder preserves the caller environment and forces CI mode', () => {
  assert.match(macosBuilder, /env:\s*\{\s*\.\.\.process\.env,\s*CI:\s*'true'\s*\}/)
})

test('both Tauri apps use committed ad-hoc macOS signing config', () => {
  for (const app of ['editor', 'reader']) {
    const config = JSON.parse(readFileSync(resolve(root, app, 'src-tauri', 'tauri.macos.conf.json'), 'utf8'))
    assert.equal(config.bundle.macOS.signingIdentity, '-')
  }
})

test('root exposes the public build-only macOS command', () => {
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
  assert.equal(pkg.scripts['release:macos'], 'node scripts/public/build-macos-release.mjs')
})

test('macosAssetName fixes the public Apple Silicon naming contract', () => {
  assert.equal(macosAssetName('editor', '0.15.0'), 'kiny-editor_0.15.0_aarch64.dmg')
  assert.equal(macosAssetName('reader', '0.15.0'), 'kiny-reader_0.15.0_aarch64.dmg')
  assert.throws(() => macosAssetName('viewer', '0.15.0'), /editor.*reader/)
  assert.throws(() => macosAssetName('editor', 'v0.15.0'), /x\.y\.z/)
})

test('planMacosSupplement builds only apps missing from either release', () => {
  const editor = macosAssetName('editor', '0.15.0')
  const reader = macosAssetName('reader', '0.15.0')
  const plan = planMacosSupplement('0.15.0', {
    gitee: [editor],
    github: [editor, reader],
  })
  assert.deepEqual(plan.missingByRemote, { gitee: [reader], github: [] })
  assert.deepEqual(plan.appsToBuild, ['reader'])
  assert.equal(plan.complete, false)
})

test('planMacosSupplement marks both complete without build work', () => {
  const names = expectedMacosAssets('0.15.0').map((asset) => asset.name)
  const plan = planMacosSupplement('0.15.0', { gitee: names, github: names })
  assert.equal(plan.complete, true)
  assert.deepEqual(plan.appsToBuild, [])
})

import {
  selectCurrentDmg,
  assertArm64Architecture,
  assertAdhocSignature,
} from './macos-release.mjs'

test('selectCurrentDmg ignores stale versions and requires exactly one current DMG', () => {
  assert.equal(selectCurrentDmg([
    'kiny-editor_0.14.0_aarch64.dmg',
    'kiny-editor_0.15.0_aarch64.dmg',
  ], 'editor', '0.15.0'), 'kiny-editor_0.15.0_aarch64.dmg')
  assert.throws(() => selectCurrentDmg([], 'editor', '0.15.0'), /恰好一个/)
  assert.throws(() => selectCurrentDmg([
    'kiny-editor_0.15.0_aarch64.dmg',
    'kiny-editor_0.15.0_aarch64-copy.dmg',
  ], 'editor', '0.15.0'), /恰好一个/)
})

test('native verification accepts arm64 plus ad-hoc and rejects other output', () => {
  assert.doesNotThrow(() => assertArm64Architecture('arm64\n'))
  assert.throws(() => assertArm64Architecture('x86_64 arm64\n'), /仅 arm64/)
  assert.doesNotThrow(() => assertAdhocSignature('Executable=x\nSignature=adhoc\n'))
  assert.throws(() => assertAdhocSignature('Authority=Developer ID Application: Example\n'), /ad-hoc/)
})
