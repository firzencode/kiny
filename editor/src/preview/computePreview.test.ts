import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { ValidatedProgram } from '@kiny/engine'
import { replay } from '@kiny/player'
import type { InteractionStep, PlayState, ResolveAsset } from '@kiny/player'
import { computePreview } from './computePreview'

vi.mock('@kiny/player', () => ({ replay: vi.fn() }))

const replayMock = vi.mocked(replay)
const program = {} as ValidatedProgram
const start = 'opening:main.kin'
const seq: InteractionStep[] = [
  { kind: 'choice', pos: 0 },
  { kind: 'input', text: '晓' },
]
const resolve: ResolveAsset = (name) => `mem://${name}`
const prevPlay = { ended: false } as PlayState

beforeEach(() => replayMock.mockReset())

describe('computePreview 薄投影', () => {
  it.each([
    ['program', null, start],
    ['start', program, null],
  ] as const)('%s 缺失时冻结上一帧，不调用 replay', (_missing, currentProgram, currentStart) => {
    const result = computePreview(currentProgram, currentStart, 7, seq, resolve, prevPlay)

    expect(replayMock).not.toHaveBeenCalled()
    expect(result).toEqual({ play: prevPlay, interactionSeq: seq, stale: true, sfx: [] })
    expect(result.play).toBe(prevPlay)
    expect(result.interactionSeq).toBe(seq)
  })

  it('向 replay 透传入参，投影 state / sfx 并按 appliedCount 截取序列', () => {
    const state = { ended: true } as PlayState
    const sfx = ['mem://done.mp3']
    replayMock.mockReturnValue({ state, appliedCount: 1, sfx })

    const result = computePreview(program, start, 7, seq, resolve, prevPlay)

    expect(replayMock).toHaveBeenCalledOnce()
    expect(replayMock).toHaveBeenCalledWith(program, start, 7, seq, resolve)
    expect(result).toEqual({ play: state, interactionSeq: [seq[0]], stale: false, sfx })
    expect(result.play).toBe(state)
    expect(result.interactionSeq).not.toBe(seq)
    expect(result.sfx).toBe(sfx)
  })
})
