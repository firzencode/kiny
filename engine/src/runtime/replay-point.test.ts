import { it, expect } from 'vitest'
import { parse, analyze, resolveStart, createStory } from '../index'
const source='~ let n=0\nfirst\n@storage_get("x",n)\n~ n+=1\nsecond\n* [end] -> END'
function program(){const r=analyze([parse(source,'main.kin')]);if(!r.program)throw new Error('fixture');return r.program}
it('captures a pure replay point and stops before future interpreter operations',()=>{
 const p=program(),start=resolveStart(p,'main.kin')!,storage={get:()=>({found:true as const,value:5}),set:()=>{},remove:()=>{}}
 const live=createStory(p,{start,storage});live.continue()
 const point=live.captureReplayPoint()
 expect(live.captureReplayPoint()).toEqual(point);expect(point.storage).toBe(0);expect(point.events).toBe(1)
 const restored=createStory(p,{start,storage,replayStop:point})
 expect(restored.continue().kind).toBe('text');expect(restored.canContinue).toBe(false);expect(restored.atReplayBoundary).toBe(true)
 restored.releaseReplayBoundary();expect(restored.canContinue).toBe(true)
 expect(restored.captureReplayPoint().storage).toBe(1)
})
it('distinguishes lookahead that consumed logic without delivering the next event',()=>{
 const p=program(),start=resolveStart(p,'main.kin')!,storage={get:()=>({found:true as const,value:5}),set:()=>{},remove:()=>{}}
 const s=createStory(p,{start,storage});s.continue();const first=s.captureReplayPoint();expect(s.canContinue).toBe(true)
 const second=s.captureReplayPoint();expect(second.events).toBe(first.events);expect(second.vmSteps).toBeGreaterThan(first.vmSteps);expect(second.storage).toBe(1)
 const r=createStory(p,{start,storage,replayStop:second});r.continue();expect(r.canContinue).toBe(false);expect(r.atReplayBoundary).toBe(true)
 r.releaseReplayBoundary();expect(r.continue().kind).toBe('text')
})
