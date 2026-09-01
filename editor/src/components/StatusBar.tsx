import type { TextStats } from '../stats/countText'

interface Props {
  /** 当前打开文件的统计；没打开 `.kin`、或它此刻解析不了时为 null。 */
  file: TextStats | null
  /** 全项目合计（解析得了的那些之和）；还没算出来时为 null。 */
  project: TextStats | null
}

/** 悬停明细，沿用本仓既有的 `title=` 惯例。 */
function detail(label: string, s: TextStats): string {
  return [
    `${label}：${s.words} 字`,
    `节点 ${s.knots} · 子节点 ${s.stitches} · 选项 ${s.choices}`,
    `命令 ${s.commands} · 跳转 ${s.diverts} · 行数 ${s.lines}`,
  ].join('\n')
}

/**
 * 编辑区底部常驻的字数条：当前文件与整个项目各一档，悬停看结构概览。
 *
 * 数不出来就显示 `—`，不猜也不解释：文件语法不完整（插值敲到一半、`~~~` 刚开头）是编辑
 * 过程中的常态，诊断面板已经在报错，字数栏跟着复述一遍只是噪音。
 */
export function StatusBar({ file, project }: Props) {
  return (
    // 不用 role="status"：那是 live region，这两个数字随编辑不断变化，
    // 屏幕阅读器会不停播报、把编辑过程盖掉。它是随时可查的背景信息，不是要通报的状态变化。
    <div className="status-bar" role="group" aria-label="字数统计">
      <span className="status-bar-item" title={file ? detail('当前文件', file) : undefined}>
        当前文件 {file ? `${file.words} 字` : '—'}
      </span>
      <span className="status-bar-sep" aria-hidden="true">
        ·
      </span>
      <span className="status-bar-item" title={project ? detail('全项目', project) : undefined}>
        全项目 {project ? `${project.words} 字` : '—'}
      </span>
    </div>
  )
}
