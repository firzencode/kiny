import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlayState } from '../driver/storyDriver'
import { applyCharactersToView } from '../characters/view'
import { EMPTY_CHARACTERS, type CharacterTable } from '../characters/table'
import { BackgroundLayer } from './BackgroundLayer'
import { StoryLog, type RevealBinding } from './StoryLog'
import { Choices } from './Choices'
import { InputBox } from './InputBox'
import { AudioController } from './AudioController'
import { AudioToggle } from './AudioToggle'
import { SfxController } from './SfxController'
import { FixedPanels, AfterPanel } from './Panels'
import { usePrefersReducedMotion } from './RevealingLine'
import { shouldAutoScroll, hasMoreBelow } from '../host/scroll'

// 模块级稳定空数组：不传 sfx 时的默认值。用 `sfx = []` 默认参会每次渲染新建数组，
// 令下游 SfxController 的「引用变化即播」误判为有新音效（Q3）。
const NO_SFX: string[] = []
/** 同理的模块级稳定空表：不传 characters 时的默认值（默认参每次渲染新建对象，会废掉 useMemo）。 */
const NO_CHARACTERS: CharacterTable = EMPTY_CHARACTERS

/**
 * 受控播放视口：只收 state + onChoose(pos)，自身不驱动 Story。
 * 驱动逻辑（advance/choose/replay/usePlayback）由消费者持有（viewer/reader 用 usePlayback，editor 用保位重算）。
 * onChoose 的入参是「第几个可见选项」(0-based 位置)；因 ChoiceView.index === 位置，二者等价。
 * sfx：本次推进新触发的一次性音效队列（瞬时，引用变化即播）；与 bgm 共用 muted。
 * reveal / onContentClick（可选）：接 usePlayback 时启用打字机逐字揭示 + 点击推进 / 跳过；不传则最新行静态呈现。
 */
export function Player({
  state, onChoose, sfx = NO_SFX, reveal, onContentClick, onSubmitInput,
  characters = NO_CHARACTERS,
}: {
  state: PlayState
  onChoose: (pos: number) => void
  sfx?: string[]
  reveal?: RevealBinding
  onContentClick?: () => void
  /** 提交 @input 输入框文本；缺省时输入框以禁用态渲染（如 editor 预览）。 */
  onSubmitInput?: (text: string) => void
  /** 作品角色表（宿主解析 `characters.json` 后传入）：渲染前给三处 spans 按说话人着色。 */
  characters?: CharacterTable
}) {
  const [muted, setMuted] = useState(false)
  const reduced = usePrefersReducedMotion()
  // 滚动容器就是 .player-content（正文在它里面滚，见 styles.css）。manual 下的箭头几何全量它。
  const contentRef = useRef<HTMLDivElement>(null)
  const autoScroll = shouldAutoScroll(state.host)
  const [moreBelow, setMoreBelow] = useState(false)
  // 量一次容器：`manual` 下方还有没露出来的内容才亮箭头。auto 下恒不亮（视角本来就跟着走）。
  const syncMoreBelow = useCallback(() => {
    const el = contentRef.current
    if (el === null || autoScroll) { setMoreBelow(false); return }
    // 减掉容器底部的内边距（.player-content 的 padding-bottom，有 120px）——它不是内容。
    // 不减的话，正文只差一点点填满一屏时箭头就亮着，而下面其实只有一片空白。
    const padBottom = parseFloat(getComputedStyle(el).paddingBottom) || 0
    setMoreBelow(hasMoreBelow({
      scrollTop: el.scrollTop, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight - padBottom,
    }))
  }, [autoScroll])
  // 读者自己滚 / 视口尺寸变了都要重算；内容长高由 StoryLog 的 onContentGrow 通知（含图片加载完撑开）。
  useEffect(() => {
    syncMoreBelow()
    const el = contentRef.current
    el?.addEventListener('scroll', syncMoreBelow, { passive: true })
    window.addEventListener('resize', syncMoreBelow)
    return () => {
      el?.removeEventListener('scroll', syncMoreBelow)
      window.removeEventListener('resize', syncMoreBelow)
    }
  }, [syncMoreBelow, state]) // state 每次推进都是新对象——内容变了就重量一次几何
  const scrollToBottom = useCallback(() => {
    const el = contentRef.current
    // 减弱动态效果下不做平滑滚动（与打字机瞬显同口径）。
    el?.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
  }, [reduced])
  // 着色收在渲染入口做一次：下游组件一行不改，且**揭示中的最新一行**（走 RevealingLine、
  // 绕开 RichText）同样吃到着色。无角色声明时返回同一批引用，不触发多余重渲染。
  const view = useMemo(() => applyCharactersToView(state, characters), [state, characters])
  return (
    <div className="player">
      <BackgroundLayer src={state.host.bg} treatment={state.host.bgTreatment} />
      <AudioController bgm={state.host.bgm} muted={muted} />
      <SfxController sfx={sfx} muted={muted} />
      <AudioToggle muted={muted} onToggle={() => setMuted((m) => !m)} />
      <FixedPanels panels={view.panels} />
      <div
        ref={contentRef}
        className="player-content"
        onClick={onContentClick ? () => onContentClick() : undefined}
      >
        <StoryLog entries={view.log} reveal={reveal} autoScroll={autoScroll} onContentGrow={syncMoreBelow} />
        {reveal?.awaitingClick && <div className="advance-indicator" aria-hidden="true" />}
        {/* manual 下的「下面还有」提示：纯图形箭头，点一下滚到底。
            `awaitingClick` 时让位给上面那个推进三角：两者都是 sticky 到视口下缘的强调色三角，
            同时在场就是两个几乎一样的三角挤在一起、一个能点一个不能。**别以为它俩天然互斥**
            ——line 模式下 manual 确实不生效，但句中点击档 `<pause>` 在 flow 下同样会亮起
            推进三角，那正是 manual 生效的场景。此刻读者本来就被要求点击，推进优先。
            stopPropagation 是必需的——它落在 .player-content 的点击区里，不拦就会连带
            触发一次推进 / 跳过打字。 */}
        {moreBelow && reveal?.awaitingClick !== true && (
          <button
            type="button"
            className="scroll-more-indicator"
            aria-label="滚动到最新内容"
            onClick={(e) => { e.stopPropagation(); scrollToBottom() }}
          />
        )}
        {state.error && (
          <p className="player-error">
            运行期错误 {state.error.file ?? ''}{state.error.line != null ? `:${state.error.line}` : ''} {state.error.message}
          </p>
        )}
        {/* 正文后固定栏：排在选项 / 输入框之前、随正文流滚动。 */}
        <AfterPanel panels={view.panels} />
        {!state.ended && !state.error && (
          state.input !== null
            ? <InputBox placeholder={state.input.placeholder} onSubmit={onSubmitInput} />
            : <Choices items={view.choices} onChoose={onChoose} />
        )}
      </div>
    </div>
  )
}
