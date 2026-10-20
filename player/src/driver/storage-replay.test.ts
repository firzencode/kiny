import { it, expect, vi } from 'vitest'
import { parse,analyze,resolveStart,createStory,plainText } from '@kiny/engine'
import type { StoryReplayPoint } from '@kiny/engine'
import { initialState,step,advance,choose } from './storyDriver'
import { replayToStory } from './replay'
import {createLiveStorageSession} from '../storage/session'
import {createImageStorageBackend} from '../storage/localStorage'
const resolve=(n:string)=>n
function setup(src:string){const a=analyze([parse(src,'main.kin')]);if(!a.program)throw new Error(JSON.stringify(a.diagnostics));return {program:a.program,start:resolveStart(a.program,'main.kin')!}}
it('stops before an unexecuted write and releases it for live continuation',()=>{
 const {program,start}=setup('first\n@storage_set("future",1)\nsecond\n* [end] -> END')
 const backend=createImageStorageBackend({records:new Map()}),live=createLiveStorageSession(backend),story=createStory(program,{start,storage:live.execution})
 const first=step(story,initialState,resolve);const checkpoint=story.captureReplayPoint()
 const result=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:live.captureTrace()},checkpoint})
 expect(result.failure).toBeUndefined();expect(result.state.log).toEqual(first.state.log);expect(result.state.ended).toBe(false);expect(backend.get('future')).toEqual({found:false})
 step(result.story,result.state,resolve);expect(backend.get('future')).toEqual({found:true,value:1})
})
it('restores historical reads and enables fresh reads after the checkpoint',()=>{
 const {program,start}=setup('~ let n=0\n@storage_get("x",n)\n{n}\n* [continue] -> A\n=== A ===\n@storage_get("x",n)\n{n}\n@storage_set("x",n+1)\n-> END')
 const backend=createImageStorageBackend({records:new Map()});backend.set('x',0)
 const live=createLiveStorageSession(backend),story=createStory(program,{start,storage:live.execution})
 advance(story,initialState,resolve);const checkpoint=story.captureReplayPoint();backend.set('x',5)
 const spy=vi.spyOn(backend,'get'),result=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:live.captureTrace()},checkpoint})
 expect(result.failure).toBeUndefined();expect(spy).not.toHaveBeenCalled()
 expect(result.state.log).toMatchObject([{kind:'narration',spans:[{text:'0'}]}])
 const next=choose(result.story,result.state,0,resolve);expect(next.state.error).toBeNull();expect(backend.get('x')).toEqual({found:true,value:6})
})
it('rejects unreachable checkpoints and unused history without physical I/O',()=>{
 const {program,start}=setup('first\n-> END'),backend=createImageStorageBackend({records:new Map()})
 const live=createStory(program,{start});step(live,initialState,resolve);const point=live.captureReplayPoint()
 for(const checkpoint of [{...point,vmSteps:point.vmSteps+99},{...point,events:-1},{...point,version:2}] as StoryReplayPoint[]) {
   const result=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:{version:1,entries:[]}},checkpoint})
   expect(result.failure?.kind).toBe('checkpoint')
 }
 const result=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:{version:1,entries:[{op:'remove',site:'unused',key:'x',outcome:{ok:true}}]}},checkpoint:point})
 expect(result.failure?.kind).toBe('storage-history')
})
it.each(['@sleep(1)\nfirst\n* [end] -> END','@panel("left","status")\nfirst\n* [end] -> END','@input(n)\nfirst\n-> END','-> END'])('restores event and pause boundaries for %s',source=>{
 const {program,start}=setup('~ let n=0\n'+source),backend=createImageStorageBackend({records:new Map()}),live=createLiveStorageSession(backend),story=createStory(program,{start,storage:live.execution})
 let state=initialState
 for(let i=0;i<5;i++) {
  const r=step(story,state,resolve);state=r.state
  const restored=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:live.captureTrace()},checkpoint:story.captureReplayPoint()})
  expect(restored.failure).toBeUndefined();expect(restored.state).toEqual(state)
  if(state.ended||state.input||state.choices.length)break
 }
})
it('restores after input and repeated interactions with lookahead',()=>{
 const {program,start}=setup('~ let n=""\n@input(n)\n-> A\n=== A ===\n{n}\n@storage_set("n",n)\n+ [again] -> A\n+ [end] -> END')
 const backend=createImageStorageBackend({records:new Map()}),live=createLiveStorageSession(backend),story=createStory(program,{start,storage:live.execution})
 let state=advance(story,initialState,resolve).state
 story.submitInput('answer');state=advance(story,{...state,input:null},resolve).state
 state=choose(story,state,0,resolve).state
 const checkpoint=story.captureReplayPoint(),set=vi.spyOn(backend,'set')
 const result=replayToStory(program,start,1,[{kind:'input',text:'answer'},{kind:'choice',pos:0}],resolve,{storage:{backend,trace:live.captureTrace()},checkpoint})
 expect(result.failure).toBeUndefined();expect(result.state).toEqual(state);expect(set).not.toHaveBeenCalled()
})

it('restores a recorded failure with no physical access or live handoff',()=>{
 const {program,start}=setup('~ let n=0\n@storage_get("n",n)\n@storage_set("n",n+1)\n@storage_get("bad",n)\n@storage_set("future",1)\n-> END')
 const backend=createImageStorageBackend({records:new Map([['bad','broken']])}),live=createLiveStorageSession(backend)
 const story=createStory(program,{start,seed:1,storage:live.execution}),first=advance(story,initialState,resolve)
 expect(first.state.error?.storageCode).toBe('corrupt');expect(backend.get('n')).toEqual({found:true,value:1})
 const checkpoint=story.captureReplayPoint(),trace=live.captureTrace();backend.set('bad',7)
 const get=vi.spyOn(backend,'get'),set=vi.spyOn(backend,'set'),remove=vi.spyOn(backend,'remove')
 const restored=replayToStory(program,start,1,[],resolve,{storage:{backend,trace},checkpoint,expectError:true})
 expect(restored.failure).toBeUndefined();expect(restored.state.error).toEqual(first.state.error);expect(restored.resumeFromCheckpoint).toBe(true)
 expect(()=>restored.storageSession!.execution.set({site:'extra',key:'future',value:1})).toThrow('存储历史不一致')
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
 for(const options of [{checkpoint:{...checkpoint,vmSteps:checkpoint.vmSteps+1},expectError:true},{checkpoint,expectError:false},{expectError:true}]) {
  expect(replayToStory(program,start,1,[],resolve,{storage:{backend,trace},...options}).failure).toBeDefined()
 }
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled()
})

it.each([
 {ending:'* [finish] -> END',kind:'choice'},
 {ending:'@input(n)',kind:'input'},
 {ending:'-> END',kind:'end'},
])('restores the actual $kind pause after narrative insertion without replay I/O',({ending,kind})=>{
 const original='~ let n=0\n@storage_get("n",n)\n@storage_set("n",n+1)\nfirst\n'+ending
 const {program,start}=setup(original),backend=createImageStorageBackend({records:new Map()}),session=createLiveStorageSession(backend)
 const story=createStory(program,{start,seed:1,storage:session.execution});advance(story,initialState,resolve)
 const checkpoint=story.captureReplayPoint(),trace=session.captureTrace()
 const edited=setup(original.replace('first\n','intro\n~ n=n\nfirst\n')).program
 const get=vi.spyOn(backend,'get'),set=vi.spyOn(backend,'set'),remove=vi.spyOn(backend,'remove')
 const restored=replayToStory(edited,start,1,[],resolve,{storage:{backend,trace},checkpoint})
 expect(restored.failure).toBeUndefined();expect(restored.state.error).toBeNull()
 expect(restored.state.log.filter(e=>e.kind==='narration').map(e=>plainText(e.spans))).toEqual(['intro','first'])
 expect(restored.state.ended).toBe(kind==='end')
 expect(restored.state.choices.map(c=>plainText(c.spans))).toEqual(kind==='choice'?['finish']:[])
 expect(restored.state.input).toEqual(kind==='input'?{placeholder:null}:null)
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
})

it('keeps existing replay behavior when the author replaces a choice with a real ending',()=>{
 const source='@storage_set("x",1)\nfirst\n* [continue] -> END',old=setup(source)
 const backend=createImageStorageBackend({records:new Map()}),session=createLiveStorageSession(backend),story=createStory(old.program,{start:old.start,seed:1,storage:session.execution})
 advance(story,initialState,resolve);const checkpoint=story.captureReplayPoint(),trace=session.captureTrace()
 const current=setup(source.replace('* [continue] -> END','-> END')),set=vi.spyOn(backend,'set')
 const result=replayToStory(current.program,current.start,1,[],resolve,{storage:{backend,trace},checkpoint})
 expect(result.failure).toBeUndefined();expect(result.state.ended).toBe(true);expect(result.story.hasEnded).toBe(true);expect(result.state.choices).toEqual([])
 expect(set).not.toHaveBeenCalled()
})

it('keeps post-choice storage out of the saved history and executes it once after restoration',()=>{
 const {program,start}=setup('~ let n=0\n* [read]\n@storage_get("x",n)\n@storage_set("x",n+1)\n{n}\n* [end] -> END')
 const backend=createImageStorageBackend({records:new Map()});backend.set('x',7)
 const get=vi.spyOn(backend,'get'),set=vi.spyOn(backend,'set'),session=createLiveStorageSession(backend)
 const story=createStory(program,{start,seed:1,storage:session.execution}),first=advance(story,initialState,resolve)
 expect(first.state.error).toBeNull();expect(first.state.choices.map(c=>plainText(c.spans))).toEqual(['read'])
 expect(session.captureTrace().entries).toEqual([]);expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled()
 const saved=JSON.parse(JSON.stringify({trace:session.captureTrace(),checkpoint:story.captureReplayPoint()}))
 const restored=replayToStory(program,start,1,[],resolve,{storage:{backend,trace:saved.trace},checkpoint:saved.checkpoint})
 expect(restored.failure).toBeUndefined();expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled()
 const next=choose(restored.story,restored.state,0,resolve).state
 expect(next.error).toBeNull();expect(next.log.filter(e=>e.kind==='narration').map(e=>plainText(e.spans))).toEqual(['7'])
 expect(get).toHaveBeenCalledTimes(1);expect(set).toHaveBeenCalledTimes(1);expect(set).toHaveBeenCalledWith('x',8)
 expect(backend.get('x')).toEqual({found:true,value:8})
})
