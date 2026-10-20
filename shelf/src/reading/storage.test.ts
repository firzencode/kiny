import {it,expect,beforeEach,vi} from 'vitest'
import {plainText} from '@kiny/engine'
import {createLibraryStorage,createLiveStorageSession,createStorageExecution,advance,choose,initialState} from '@kiny/player'
import {loadFromLibrary} from './loadFromLibrary'
import {captureSave,restoreSave} from '../saves/snapshot'
import type {UnzippedKip} from '../kip/unzipKip'
function pkg(src:string,id?:string):UnzippedKip{return {manifestName:'project.kiw',manifestText:JSON.stringify({name:'temp',id,engine:'0.1.0',version:'1',entry:'main.kin'}),kinFiles:new Map([['main.kin',src]]),assets:new Map(),cssFiles:new Map(),charactersText:null}}
beforeEach(()=>localStorage.clear())
it('rejects storage only when an identity-less temporary book reaches a command',()=>{
 const ordinary=loadFromLibrary(pkg('opening\n-> END'));expect(advance(ordinary.story,initialState,n=>n).state.error).toBeNull()
 const book=loadFromLibrary(pkg('first\n@storage_set("x",1)\n-> END'))
 expect(book.story.continue().kind).toBe('text')
 const result=advance(book.story,initialState,n=>n)
 expect(result.state.error).toMatchObject({storageCode:'unsupported',file:'main.kin',line:2})
 expect(result.state.error?.message).toContain('稳定 id');expect(localStorage.length).toBe(0)
})
it('supports stable-id temporary books independently of IndexedDB',()=>{
 const book=loadFromLibrary(pkg('@storage_set("x",1)\n-> END','storage-demo-a'))
 expect(advance(book.story,initialState,n=>n).state.error).toBeNull()
 expect(book.storage.get('x')).toEqual({found:true,value:1})
 const other=loadFromLibrary(pkg('-> END','storage-demo-b'))
 expect(other.storage.get('x')).toEqual({found:false})
})
it('restores snapshots with a live backend and never rolls back external values',()=>{
 const book=loadFromLibrary(pkg('~ let n=0\n@storage_get("x",n)\n{n}\n* [go] -> A\n=== A ===\n@storage_get("x",n)\n@storage_set("x",n+1)\n-> END'),m=>createLibraryStorage(m.id,'library-a'))
 const play=advance(book.story,initialState,n=>n).state;expect(play.error).toBeNull()
 const saved=captureSave(book.story,play,'manual','manual',1,'library-a');book.storage.set('x',5)
 const restored=restoreSave(book.program,saved,createLiveStorageSession(book.storage).execution)
 if(!restored.ok)throw new Error(restored.reason)
 expect(book.storage.get('x')).toEqual({found:true,value:5})
 expect(choose(restored.story,restored.play,0,n=>n).state.error).toBeNull();expect(book.storage.get('x')).toEqual({found:true,value:6})
})

it.each([
 {name:'non-entry declarations',expected:'hello',files:[
  ['main.kin','first\n* [go] -> A\n=== A ===\n{greeting()}\n-> END'],
  ['other.kin','~ let n=0\n@storage_get("x",n)\n~ function greeting(){return "hello"}\n-> END\n=== Unused ===\n-> END'],
 ] as [string,string][]},
 {name:'conditional read closure',expected:'Alice',files:[['main.kin','~ let profile={name:"default"}\n@if {true}\n> @storage_get("profile",profile)\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\n~ profile=null\nfirst\n* [go] -> A\n=== A ===\n{greeting()}\n-> END']] as [string,string][]},
])('snapshot load preserves $name without storage I/O',({files,expected})=>{
 const source=pkg('','storage-demo-a');source.kinFiles=new Map(files)
 const book=loadFromLibrary(source)
 book.storage.set('profile',{name:'Alice'})
 const play=advance(book.story,initialState,n=>n).state;expect(play.error).toBeNull()
 const saved=JSON.parse(JSON.stringify(captureSave(book.story,play,'manual','manual',1,'library-a')))
 const get=vi.spyOn(book.storage,'get'),set=vi.spyOn(book.storage,'set'),remove=vi.spyOn(book.storage,'remove')
 const restored=restoreSave(book.program,saved,createStorageExecution(book.storage))
 expect(restored.ok).toBe(true);if(!restored.ok)throw new Error(restored.reason)
 const next=choose(restored.story,restored.play,0,n=>n).state
 expect(next.error).toBeNull()
 expect(next.log.filter(e=>e.kind==='narration').map(e=>plainText(e.spans))).toEqual(['first',expected])
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
})
