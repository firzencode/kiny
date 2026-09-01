import type { ScrollMode, StepMode } from './commands'

/**
 * 播放层是否该把阅读视角自动跟到最新内容（`@scroll_mode` 的落地判据，四端 + editor 预览共用）。
 *
 * 三条规则收在这一处，别在各调用点自行拼判断：
 * - **line 模式恒跟**：点击就是读者明确的推进意图，新行若落在屏幕外，读者看到的是「点了没反应」；
 *   且 line 一次只多一行，跟进量小，本就不构成拖拽。故 `manual` 在 line 下不生效。
 * - **flow + manual 不跟**：正是「长段正文一路流动、视角被持续拖向末尾」的那条路径。
 * - **其余跟**——含老存档：`scrollMode` 是后加的字段，旧快照里没有（运行期是 `undefined`），
 *   走到这里自然回落 `auto`，不需要存档迁移。参数类型故意把它写成可选，就是为了这条。
 */
export function shouldAutoScroll(host: { stepMode: StepMode; scrollMode?: ScrollMode }): boolean {
  if (host.stepMode === 'line') return true
  return host.scrollMode !== 'manual'
}

/**
 * 「下方还有没看到的内容」的松弛量（px）。
 * 取 24 —— 小于一行正文（`--kiny-prose-size` 档位下行高 ~28px），故「还差不到 24px 到底」
 * 一律算已到底：那点余量里不可能藏着一整行字，却足以吸收亚像素与缩放带来的抖动
 * （分数 devicePixelRatio 下 `scrollHeight - scrollTop - clientHeight` 常年停在 0.5 上下，
 * 用 `> 0` 判会让箭头在滚到底后仍固执地亮着）。
 */
export const BOTTOM_SLACK = 24

/**
 * 滚动容器下方是否还有内容没露出来（`manual` 下提示箭头的可见性判据）。
 * 纯函数吃三个数字：jsdom 里 `scrollHeight` / `clientHeight` 恒为 0，几何断言只有在这里
 * 直接喂数字才验得到真东西，接线部分交给 e2e。
 */
export function hasMoreBelow(m: { scrollTop: number; clientHeight: number; scrollHeight: number }): boolean {
  return m.scrollHeight - m.scrollTop - m.clientHeight > BOTTOM_SLACK
}
