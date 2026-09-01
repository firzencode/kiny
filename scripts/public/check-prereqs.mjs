#!/usr/bin/env node
// 前置依赖自检：在构建 / 开发脚本真正开跑前，把「依赖没装齐」翻译成人话。
//
// 用法（cwd 任意，路径按脚本自身位置解析到仓库根）：
//   node scripts/public/check-prereqs.mjs engine player      # 要求这些子项目已装依赖
//   node scripts/public/check-prereqs.mjs --rust editor      # 额外要求 Rust 工具链（Tauri 桌面端）
//
// 缺什么就打印缺什么 + 修复命令，然后以退出码 1 中断，避免下游报出
// 「tsc: not found」「cargo metadata: No such file」这类离根因很远的错。

import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const args = process.argv.slice(2)
const needRust = args.includes('--rust')
const subprojects = args.filter((a) => !a.startsWith('--'))

const problems = []

const missingDeps = subprojects.filter((name) => !existsSync(join(repoRoot, name, 'node_modules')))
if (missingDeps.length > 0) {
  problems.push(
    [
      `子项目依赖未安装：${missingDeps.join(', ')}`,
      '',
      '  本仓库是多子项目布局，且不使用 npm workspaces——根目录自身没有任何依赖，',
      '  在根跑 `npm install` 不会安装任何子项目。请改用：',
      '',
      '      npm run install:all',
    ].join('\n'),
  )
}

if (needRust && !hasCargo()) {
  problems.push(
    [
      '未找到 Rust 工具链（cargo）',
      '',
      '  editor / reader 是 Tauri 2 桌面应用，其桌面端由 Rust 编译，需要 rustup。',
      '  安装（https://rustup.rs/）：',
      '',
      process.platform === 'win32'
        ? '      从 https://rustup.rs/ 下载 rustup-init.exe 并运行'
        : "      curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh",
      '',
      '  装完新开一个终端（或 source "$HOME/.cargo/env"）让 PATH 生效后重试。',
      '  只想看网页端而不需要桌面壳，可以改跑 `npm run dev:viewer`（纯浏览器，无需 Rust）。',
    ].join('\n'),
  )
}

if (problems.length > 0) {
  console.error('')
  console.error('缺少前置依赖，已中止：')
  console.error('')
  for (const p of problems) console.error(`  ✗ ${p}\n`)
  console.error('  完整前置依赖清单见 README.md 的「构建 / 开发 / 测试」节。')
  console.error('')
  process.exit(1)
}

function hasCargo() {
  // Windows 上 cargo 是 .exe，需经 shell 解析 PATHEXT
  const r = spawnSync('cargo', ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' })
  return r.status === 0
}
