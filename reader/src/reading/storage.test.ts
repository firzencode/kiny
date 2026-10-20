import {it,expect,beforeEach,vi} from 'vitest'
import {plainText} from '@kiny/engine'
import {createLibraryStorage,createLiveStorageSession,createStorageExecution,advance,choose,initialState} from '@kiny/player'
import {assembleStory} from './assembleStory'
import {captureSave,restoreSave} from '../saves/snapshot'
const meta={id:'storage-demo-a',name:'demo',version:'1',engine:'0.1.0',entry:'main.kin'}
beforeEach(()=>localStorage.clear())
it('binds stable identity through assembly and snapshot restore without replay writes',()=>{
 const src='~ let n=0\n@storage_get("x",n)\n{n}\n* [continue] -> A\n=== A ===\n@storage_get("x",n)\n{n}\n@storage_set("x",n+1)\n-> END'
 const a=assembleStory(JSON.stringify(meta),new Map([['main.kin',src]]),1,'project.kiw',m=>createLibraryStorage(m.id,'library-a'))
 if(!a.ok)throw new Error(a.message)
 const play=advance(a.story,initialState,n=>n).state;expect(play.error).toBeNull()
 const saved=captureSave(a.story,play,'manual','manual',1);a.storage.set('x',5)
 const restore=restoreSave(a.program,saved,createLiveStorageSession(a.storage).execution)
 if(!restore.ok)throw new Error(restore.reason)
 expect(a.storage.get('x')).toEqual({found:true,value:5});expect(restore.play).toEqual(play)
 expect(choose(restore.story,restore.play,0,n=>n).state.error).toBeNull();expect(a.storage.get('x')).toEqual({found:true,value:6})
 expect(createLibraryStorage(meta.id,'other-library').get('x')).toEqual({found:true,value:6})
 expect(JSON.stringify(saved)).not.toContain('kiny-storage:')
})
it('isolates legacy books by library identity',()=>{
 const a=createLibraryStorage(undefined,'a'),b=createLibraryStorage(undefined,'b');a.set('x',1)
 expect(b.get('x')).toEqual({found:false})
})

it.each([
 {name:'non-entry declarations',expected:'hello',files:[
  ['main.kin','first\n* [go] -> A\n=== A ===\n{greeting()}\n-> END'],
  ['other.kin','~ let n=0\n@storage_get("x",n)\n~ function greeting(){return "hello"}\n-> END\n=== Unused ===\n-> END'],
 ] as [string,string][]},
 {name:'conditional read closure',expected:'Alice',files:[['main.kin','~ let profile={name:"default"}\n@if {true}\n> @storage_get("profile",profile)\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\n~ profile=null\nfirst\n* [go] -> A\n=== A ===\n{greeting()}\n-> END']] as [string,string][]},
])('snapshot load preserves $name without storage I/O',({files,expected})=>{
 const a=assembleStory(JSON.stringify(meta),new Map(files),1,'project.kiw',m=>createLibraryStorage(m.id,'library-a'))
 if(!a.ok)throw new Error(a.message)
 a.storage.set('profile',{name:'Alice'})
 const play=advance(a.story,initialState,n=>n).state;expect(play.error).toBeNull()
 const saved=JSON.parse(JSON.stringify(captureSave(a.story,play,'manual','manual',1)))
 const get=vi.spyOn(a.storage,'get'),set=vi.spyOn(a.storage,'set'),remove=vi.spyOn(a.storage,'remove')
 const restored=restoreSave(a.program,saved,createStorageExecution(a.storage))
 expect(restored.ok).toBe(true);if(!restored.ok)throw new Error(restored.reason)
 const next=choose(restored.story,restored.play,0,n=>n).state
 expect(next.error).toBeNull()
 expect(next.log.filter(e=>e.kind==='narration').map(e=>plainText(e.spans))).toEqual(['first',expected])
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
})
