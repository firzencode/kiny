import {it,expect,beforeEach} from 'vitest'
import {createViewerStorage,parseViewerStorageSnapshot} from './storage'
import {buildStory} from './buildStory'
import {advance,initialState} from '@kiny/player'
import {listSaves,writeSave} from './saves'
beforeEach(()=>localStorage.clear())
it('binds viewer identity at assembly with no eager browser access',()=>{
 const a=buildStory(JSON.stringify({name:'demo',id:'storage-demo-a',engine:'0.1.0',version:'1',entry:'main.kin'}),new Map([['main.kin','@storage_set("x",1)\n-> END']]),'',1)
 if(!a.ok)throw new Error(a.message)
 expect(localStorage.length).toBe(0)
 expect(advance(a.value.story,initialState,n=>n).state.error).toBeNull()
 expect(createViewerStorage({name:'renamed',id:'storage-demo-a'}).get('x')).toEqual({found:true,value:1})
})
it('strictly validates storage payload and preserves corrupt or future payloads in save lists',()=>{
 for(const storage of [{version:1,trace:{version:1,entries:[]},checkpoint:{version:1,interactions:0,events:0,storage:0,vmSteps:0,boundary:'event'},failed:false},{version:2,trace:[]},{version:1,trace:{version:2,entries:[]},checkpoint:{}},{version:1,trace:{version:1,entries:[]},checkpoint:{version:1,interactions:0,events:-1,storage:0,vmSteps:0,boundary:'event'}}]){
  expect(()=>parseViewerStorageSnapshot(storage)).toThrow()
  const base={id:'bad',kind:'manual' as const,seed:1,seq:[],meta:{timestamp:1,label:'old'},storage}
  writeSave('test-saves',base);writeSave('test-saves',{id:'auto',kind:'auto',seed:2,seq:[],meta:{timestamp:2,label:'new'}})
  expect(listSaves('test-saves').find(s=>s.id==='bad')?.storage).toEqual(storage)
 }
})
