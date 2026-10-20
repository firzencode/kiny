import {beforeEach,it,expect} from 'vitest'
import {parse,analyze,resolveStart} from '@kiny/engine'
import {resolveStorageScope,createLocalStorageBackend} from '@kiny/player'
import {createPreviewStorageRun,restorePreviewStory} from './storage'
import {computePreview,computePreviewForward} from './computePreview'
const scope=resolveStorageScope('preview','storage-demo-a',{kind:'project',value:'/proj'})
const source='~ let n=0\n@storage_get("count",n)\n~ n+=1\n@storage_set("count",n)\ncount {n}\n* [finish] -> A\n=== A ===\n@storage_get("count",n)\n~ n+=1\n@storage_set("count",n)\n-> END'
function program(src=source){const r=analyze([parse(src,'main.kin')]);if(!r.program)throw new Error(JSON.stringify(r.diagnostics));return {program:r.program,start:resolveStart(r.program,'main.kin')!}}
beforeEach(()=>localStorage.clear())
it('keeps ten source recomputations in shadow storage',()=>{
 const run=createPreviewStorageRun(scope),p=program()
 let snap=computePreview(p.program,p.start,1,[],n=>n,null,run)
 expect(run.backend.get('count')).toEqual({found:true,value:1})
 for(let i=0;i<10;i++) {const edit=program(source.replace('count {n}',`edit${i} {n}`));snap=computePreview(edit.program,edit.start,1,[],n=>n,snap.play,run)}
 expect(run.backend.get('count')).toEqual({found:true,value:1})
 snap=computePreviewForward(p.program,p.start,1,[],{kind:'choice',pos:0},n=>n,snap.play,run)
 expect(snap.play?.error).toBeNull();expect(run.backend.get('count')).toEqual({found:true,value:2})
 computePreview(p.program,p.start,1,[],n=>n,snap.play,run)
 expect(run.backend.get('count')).toEqual({found:true,value:2})
 expect(createLocalStorageBackend({...scope,purpose:'play'}).get('count')).toEqual({found:false})
})
it('keeps source-inserted writes private and enables only future live operations',()=>{
 const run=createPreviewStorageRun(scope),p=program();computePreview(p.program,p.start,1,[],n=>n,null,run)
 const edit=program(source.replace('count {n}','@storage_set("inserted",99)\ncount {n}'))
 computePreview(edit.program,edit.start,1,[],n=>n,null,run)
 expect(run.backend.get('inserted')).toEqual({found:false})
 const r=restorePreviewStory(edit.program,edit.start,1,[],n=>n,run)
 expect(r.state.error).toBeNull();expect(run.backend.get('inserted')).toEqual({found:false})
 run.live.execution.set({site:'new',key:'next',value:3});expect(run.backend.get('next')).toEqual({found:true,value:3})
})
it('revokes old execution without clearing persisted preview values',()=>{
 const run=createPreviewStorageRun(scope);run.live.execution.set({site:'s',key:'x',value:1});run.invalidate()
 expect(()=>run.live.execution.set({site:'old',key:'x',value:2})).toThrow()
 const next=createPreviewStorageRun(scope);expect(next.backend.get('x')).toEqual({found:true,value:1})
 const other=createPreviewStorageRun(resolveStorageScope('preview','storage-demo-b',{kind:'project',value:'/other'}));expect(other.backend.get('x')).toEqual({found:false})
})
it('freezes invalid source and supports consecutive live input/choice/input',()=>{
 const run=createPreviewStorageRun(scope),p=program('~ let n=""\n-> A\n=== A ===\n@input(n)\n@storage_set("last",n)\n{n}\n+ [again] -> A\n+ [end] -> END')
 let snap=computePreview(p.program,p.start,1,[],n=>n,null,run)
 snap=computePreviewForward(p.program,p.start,1,[],{kind:'input',text:'one'},n=>n,snap.play,run)
 expect(run.backend.get('last')).toEqual({found:true,value:'one'})
 const frozen=computePreview(null,null,1,snap.interactionSeq,n=>n,snap.play,run)
 expect(frozen.stale).toBe(true);expect(frozen.play).toBe(snap.play)
 snap=computePreview(p.program,p.start,1,snap.interactionSeq,n=>n,snap.play,run)
 snap=computePreviewForward(p.program,p.start,1,snap.interactionSeq,{kind:'choice',pos:0},n=>n,snap.play,run)
 expect(snap.play?.input).not.toBeNull()
 snap=computePreviewForward(p.program,p.start,1,snap.interactionSeq,{kind:'input',text:'two'},n=>n,snap.play,run)
 expect(snap.play?.error).toBeNull();expect(run.backend.get('last')).toEqual({found:true,value:'two'})
})
