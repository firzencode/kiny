import { describe, it, expect } from 'vitest'
import { shouldAutoScroll, hasMoreBelow, BOTTOM_SLACK } from './scroll'
import { emptyHost } from './commands'

describe('shouldAutoScroll', () => {
  it('默认（flow + auto）跟到底', () => {
    expect(shouldAutoScroll(emptyHost)).toBe(true)
  })
  it('flow + manual 不跟——本任务要修的那条路径', () => {
    expect(shouldAutoScroll({ stepMode: 'flow', scrollMode: 'manual' })).toBe(false)
  })
  it('line + manual 仍跟（豁免规则的正向钉：点击是读者的推进意图，视角必须响应）', () => {
    expect(shouldAutoScroll({ stepMode: 'line', scrollMode: 'manual' })).toBe(true)
  })
  it('line + auto 跟', () => {
    expect(shouldAutoScroll({ stepMode: 'line', scrollMode: 'auto' })).toBe(true)
  })
  it('老存档缺 scrollMode 字段 → 回落 auto（不需要存档迁移）', () => {
    expect(shouldAutoScroll({ stepMode: 'flow' })).toBe(true)
  })
})

describe('hasMoreBelow', () => {
  it('内容比视口高且停在顶部 → 下方有内容', () => {
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 600, scrollHeight: 2000 })).toBe(true)
  })
  it('已滚到底 → 无', () => {
    expect(hasMoreBelow({ scrollTop: 1400, clientHeight: 600, scrollHeight: 2000 })).toBe(false)
  })
  it('内容不足一屏 → 无（短正文不该亮箭头）', () => {
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 600, scrollHeight: 400 })).toBe(false)
  })
  it('差额恰好等于松弛量 → 算已到底（阈值取「大于」）', () => {
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 600, scrollHeight: 600 + BOTTOM_SLACK })).toBe(false)
  })
  it('差额刚超过松弛量 → 有', () => {
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 600, scrollHeight: 601 + BOTTOM_SLACK })).toBe(true)
  })
  it('亚像素残差不点亮箭头（分数 devicePixelRatio 下滚到底常年停在 0.5 上下）', () => {
    expect(hasMoreBelow({ scrollTop: 1399.5, clientHeight: 600, scrollHeight: 2000 })).toBe(false)
  })
})
