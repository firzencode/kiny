import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RichSpan } from '@kiny/engine'
import type { LogEntry } from '../driver/storyDriver'
import { RichText } from './RichText'
import { RevealingLine, usePrefersReducedMotion, type AwaitKind } from './RevealingLine'
import { liftLineClasses, spanClassName } from './spanClasses'

// 每个 image LogEntry 代表一次独立的 @img 事件；属性完全相同也不能共用组件状态。
// WeakMap 同时保证同一事件在无关重渲染中 key 稳定，并让被 @clear 丢弃的条目可自然回收。
const illustrationKeys = new WeakMap<Extract<LogEntry, { kind: 'image' }>, number>()
let nextIllustrationKey = 1

function illustrationKey(entry: Extract<LogEntry, { kind: 'image' }>): number {
  const hit = illustrationKeys.get(entry)
  if (hit !== undefined) return hit
  const key = nextIllustrationKey++
  illustrationKeys.set(entry, key)
  return key
}

/** 打字机揭示绑定：给 StoryLog 的**最新一行**逐字揭示 + 淡入；不传则全部静态呈现。 */
export interface RevealBinding {
  /** 出字速度（字 / 秒，@text_speed）；0 = 瞬显。 */
  speed: number
  /** 每字淡入时长（ms，@text_fade）。 */
  fade: number
  /** 递增以立即整行显示（点击跳过打字）。 */
  skipToken?: number
  /** 最新一行揭示完成时触发一次（**整行**完成；句中 `<pause>` 停顿不触发）。 */
  onLatestRevealed?: () => void
  /**
   * 最新一行正停在句中 `<pause>` 标记处的档位 / 已续段（null）。宿主据此做点击门控：
   * 两档都拦下点击，`'click'` 转为续段并亮推进提示三角，`'timed'` 拦下后丢弃、三角不亮。
   */
  onAwaitingPause?: (waiting: AwaitKind) => void
  /**
   * 正在等读者点击——Player 据此显示底部推进提示三角（并让滚动提示箭头让位）。
   * 两种来源：line 模式整行已显示完、等点击出下一行；**以及句中点击档 `<pause>` 停在标记处
   * （这一种与 stepMode 无关，flow 下同样会亮）**。别把它当成「line 模式专用」。
   */
  awaitingClick?: boolean
  /**
   * 宿主要求这一行**立即完成、不做任何等待**：整行瞬显，句中 `<pause>` 两档一并跳过。
   * 目前只有 editor 预览的「快进」调试开关会传（读者端不传，行为一行不变）。
   *
   * 与 `speed: 0` 是两回事，别合并：`speed: 0` 是**作者**用 `@text_speed(0)` 表达的作品设定，
   * 停顿照留（那是叙事节奏，不是动效）；本字段是**宿主**表达的调试意图，停顿一并跳过。
   */
  instant?: boolean
}

/**
 * 叙事流：逐条渲染 LogEntry。传 reveal 时最新一行走打字机揭示。
 *
 * `autoScroll`（默认真）为假时**一次也不主动滚**——`@scroll_mode("manual")` 的落地：视角归读者。
 * 判据不在本组件里算（宿主传进来，唯一真相源是 `host/scroll.ts` 的 `shouldAutoScroll`）。
 * `onContentGrow` 是给宿主的「内容长了 / 图加载完了」通知，用于重算提示箭头的几何——
 * 与滚不滚无关，两态都发。
 */
export function StoryLog({ entries, reveal, autoScroll = true, onContentGrow }: {
  entries: LogEntry[]
  reveal?: RevealBinding
  autoScroll?: boolean
  onContentGrow?: () => void
}) {
  const endRef = useRef<HTMLDivElement>(null)
  const grew = useCallback(() => {
    if (autoScroll) endRef.current?.scrollIntoView({ behavior: 'smooth' })
    onContentGrow?.()
  }, [autoScroll, onContentGrow])
  useEffect(() => {
    grew()
  }, [entries.length, grew])

  // 最新一条**内容**（narration / image / divider）的下标（其后可能跟 end 标记）。
  // narration 走打字机揭示；image 与 divider 无揭示过程，但仍须占住这个位置——否则它上面那条
  // narration 会被误当成「最新」而重播一遍打字机。
  let latestContent = -1
  for (let i = entries.length - 1; i >= 0; i--) {
    const k = entries[i]!.kind
    if (k === 'narration' || k === 'image' || k === 'divider') {
      latestContent = i
      break
    }
  }
  const latest = latestContent >= 0 ? entries[latestContent]! : null
  // 无揭示过程的内容行（插图 / 分割线）：两者对宿主推进的语义完全一致，合并成一个上报源。
  const latestInstant = latest !== null && (latest.kind === 'image' || latest.kind === 'divider') ? latest : null

  // 最新条目是插图 / 分割线 → 立即上报一次「揭示完成」（视作零时长揭示）。**必需**：宿主在 commit
  // 时置 revealingRef=true，此后的推进全靠该回调解锁；它们不挂 RevealingLine 就没有回调来源，
  // flow 模式会永久卡死、line 模式的推进提示三角永不亮。走这条路则两套逻辑全部复用、宿主一行不改。
  //
  // 判重按 **entry 对象身份**，不能按下标：`@clear` 把 log 清空发生在**同一次 step 内**，
  // 故「清屏后紧跟一张插图」渲染出的两次都是下标 0，按下标判重会漏报第二张 → 永久死锁。
  // reduceEvent 每次执行 `@img` / `@divider` 都新造对象，身份天然唯一。
  const onLatestRevealed = reveal?.onLatestRevealed
  const reportedRef = useRef<LogEntry | null>(null)
  useEffect(() => {
    // 无 cleanup + ref 判重：StrictMode 的 create→destroy→create 双跑也只上报一次
    // （两次报 = flow 多走一步 = 下一行的打字机被静默跳过）。
    // 没有 reveal 绑定时**不消耗**判重槽：否则「先无绑定渲染、后挂上绑定」会被当成已报过，
    // 宿主再也等不到这一条的揭示完成——正是本判重要防的那类死锁。
    if (latestInstant !== null && onLatestRevealed !== undefined && reportedRef.current !== latestInstant) {
      reportedRef.current = latestInstant
      onLatestRevealed()
    }
  }, [latestInstant, onLatestRevealed])

  return (
    <div className="story-log">
      {entries.map((e, i) =>
        e.kind === 'narration' ? (
          <NarrationLine
            key={i}
            spans={e.spans}
            reveal={reveal && i === latestContent ? reveal : undefined}
          />
        ) : e.kind === 'image' ? (
          // `@clear` 后新图常重新落在同一下标，且可能与旧图属性完全相同；事件身份让它重新 mount，
          // 同一事件的无关重算则保持稳定。
          <Illustration key={`image:${illustrationKey(e)}`} entry={e} onLoad={grew} />
        ) : e.kind === 'divider' ? (
          <Divider key={i} entry={e} />
        ) : (
          <p key={i} className="story-end">—— 故事结束 ——</p>
        ),
      )}
      <div ref={endRef} />
    </div>
  )
}

/**
 * 正文插图。基线 class `kin-illustration` 恒在（作品 css 的统一挂载点），作者类名只作追加覆盖。
 * load / error 共用一次性 settle：成功时淡入，失败时也立即显示原生 `alt`；两条路径都只通知一次
 * 内容增长。`auto` 下补一次滚到底（图片加载前高度为 0），`manual` 下只重算箭头、不动视角。
 */
function Illustration({ entry, onLoad }: { entry: Extract<LogEntry, { kind: 'image' }>; onLoad: () => void }) {
  const cls = entry.cls ? `kin-illustration ${spanClassName([entry.cls])}` : 'kin-illustration'
  const reduced = usePrefersReducedMotion()
  const [visible, setVisible] = useState(reduced)
  const settledRef = useRef(false)
  const settle = useCallback(() => {
    if (settledRef.current) return
    settledRef.current = true
    setVisible(true)
    onLoad()
  }, [onLoad])
  return (
    <img
      className={cls}
      src={entry.src}
      alt={entry.alt ?? ''}
      data-visibility={visible ? 'visible' : 'pending'}
      onLoad={settle}
      onError={settle}
    />
  )
}

/**
 * 正文分割线。用真 `<hr>`（原生 separator 语义），作为 story-log 的**直接子元素**——块级元素
 * 套进 `<p class="narration">` 是无效 HTML 嵌套，这正是分割线走命令而非行内标签的原因。
 * 基线 class `kin-divider` 恒在（作品 css 的统一挂载点），作者类名只作追加覆盖，同 `kin-illustration`。
 */
function Divider({ entry }: { entry: Extract<LogEntry, { kind: 'divider' }> }) {
  const cls = entry.cls ? `kin-divider ${spanClassName([entry.cls])}` : 'kin-divider'
  return <hr className={cls} />
}

/**
 * 一行叙事。覆盖整行的作品 class（`<class=letter>` 包住全行）提升到 `.narration` 段落上，
 * 让作者的块级样式（背景 / 边框 / 内边距）作用于整行；只包片段的 class 留在 span 上。
 * 传 reveal 时该行走打字机揭示（揭示态与定格态用同一份剥离后的 spans，class 归属不闪变）。
 */
function NarrationLine({ spans, reveal }: { spans: RichSpan[]; reveal?: RevealBinding }) {
  const { lineClasses, spans: body } = useMemo(() => liftLineClasses(spans), [spans])
  const cls = spanClassName(lineClasses)
  return (
    <p className={cls ? `narration ${cls}` : 'narration'}>
      {reveal ? (
        <RevealingLine
          spans={body}
          speed={reveal.speed}
          fade={reveal.fade}
          skipToken={reveal.skipToken}
          instant={reveal.instant}
          onComplete={reveal.onLatestRevealed}
          onAwaitingPause={reveal.onAwaitingPause}
        />
      ) : (
        <RichText spans={body} />
      )}
    </p>
  )
}
