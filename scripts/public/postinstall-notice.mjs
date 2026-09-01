#!/usr/bin/env node
// 根 `npm install` 的善后提示。
//
// 本仓库不使用 npm workspaces，根 package.json 自身没有任何依赖——在根跑
// `npm install` 会「成功」退出却一个子项目都没装，等到 build / dev 才炸在
// 「tsc: not found」上。这里在装完当场把正确入口告诉人。
//
// 只提示、不失败（退出码恒为 0）：postinstall 报错会让 npm install 整体变红。

import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const SUBPROJECTS = [
  'engine', 'player', 'error-report', 'viewer',
  'editor', 'reader', 'tutorial', 'cli', 'shelf', 'e2e',
]

// 只看实际存在的子项目目录：开源镜像仓是白名单子集（无 tutorial / cli / e2e），
// 照单全查会对镜像用户永久误报「尚未安装」。
const missing = SUBPROJECTS.filter(
  (name) => existsSync(join(repoRoot, name)) && !existsSync(join(repoRoot, name, 'node_modules')),
)

if (missing.length > 0) {
  console.log('')
  console.log('  注意：根目录没有依赖，刚才这次 `npm install` 并没有安装任何子项目。')
  console.log(`  本仓库是多子项目布局（不使用 npm workspaces），尚未安装：${missing.join(', ')}`)
  console.log('')
  console.log('  请改跑：')
  console.log('')
  console.log('      npm run install:all')
  console.log('')
  console.log('  editor / reader 是 Tauri 桌面端，另需 Rust 工具链（https://rustup.rs/）。')
  console.log('  完整前置依赖清单见 README.md 的「构建 / 开发 / 测试」节。')
  console.log('')
}
