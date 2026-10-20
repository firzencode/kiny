import { describe, it, expect, vi } from 'vitest'
import { parse, analyze, resolveStart, createStory, restoreStory, plainText, RuntimeError, assembleFromFiles } from '../index'
import type { Story, StorageExecution, JsonValue } from '../index'
function story(src:string,storage?:StorageExecution):Story {
  const a=analyze([parse(src,'storage.kin')]); if(!a.program)throw new Error(JSON.stringify(a.diagnostics))
  return createStory(a.program,{start:resolveStart(a.program,'storage.kin')!,storage})
}
function text(s:Story):string[] { const out:string[]=[];while(s.canContinue){const e=s.continue();if(e.kind==='text')out.push(plainText(e.spans))}return out }
describe('interpreted storage commands',()=>{
  it('keeps a writable target at 7 when the key is missing',()=>{
    const get=vi.fn(()=>({found:false as const})),set=vi.fn(),remove=vi.fn()
    const s=story('~ let clear_count=7\n@storage_get("",clear_count)\n{clear_count}\n@storage_set("x",clear_count)\n@storage_remove("missing")\n-> END',{get,set,remove})
    expect(text(s)).toEqual(['7']);expect(get).toHaveBeenCalledTimes(1);expect(set).toHaveBeenCalledWith(expect.objectContaining({key:'x',value:7}));expect(remove).toHaveBeenCalledTimes(1)
    for(let i=0;i<10;i++) expect(s.canContinue).toBe(false)
    expect(set).toHaveBeenCalledTimes(1)
  })
  it('flushes preceding text before writes and reads null immediately',()=>{
    const set=vi.fn(), get=vi.fn(()=>({found:true as const,value:null}))
    const s=story('~ let n=7\nfirst\n@storage_set("x",1)\n@storage_get("x",n)\n{n===null ? "null" : "wrong"}\n-> END',{get,set,remove:vi.fn()})
    expect(s.continue().kind).toBe('text');expect(set).not.toHaveBeenCalled()
    expect(text(s)).toEqual(['null']);expect(set).toHaveBeenCalledTimes(1)
  })
  it('writes the visible local binding instead of global const',()=>{
    const s=story('~ const n=1\n-> A\n=== A ===\n~ let n=2\n@storage_get("x",n)\n{n}\n-> END',{get:()=>({found:true,value:9}),set:()=>{},remove:()=>{}})
    expect(text(s)).toEqual(['9'])
  })
  it('validates runtime key types and missing actual bindings before I/O',()=>{
    for(const src of ['~ let n=1\n@storage_get(1,n)\n-> END','=== A ===\n@storage_get("x",n)\n~ let n=1\n-> END']) {
      const get=vi.fn(()=>({found:false as const}));const s=story(src,{get,set:vi.fn(),remove:vi.fn()})
      expect(()=>text(s)).toThrow(RuntimeError);expect(get).not.toHaveBeenCalled()
    }
  })
  it('reports unsupported commands at the source and never retries a failed write',()=>{
    const s=story('@storage_set("x",1)\n-> END')
    expect(()=>s.canContinue).toThrow('不支持持久化存储')
    try{s.canContinue}catch(e){expect(e).toMatchObject({file:'storage.kin',line:1})}
    const set=vi.fn(()=>{throw new Error('unavailable')});const failed=story('@storage_set("x",1)\n-> END',{get:()=>({found:false}),set,remove:()=>{}})
    expect(()=>failed.canContinue).toThrow();expect(()=>failed.canContinue).toThrow();expect(set).toHaveBeenCalledTimes(1)
  })
  it('injects execution through assembly and snapshot restoration',()=>{
    const storage:StorageExecution={get:()=>({found:true,value:8}),set:vi.fn(),remove:vi.fn()}
    const src='~ let n=0\n* [go] -> A\n=== A ===\n@storage_get("n",n)\n{n}\n-> END'
    const a=assembleFromFiles('{"name":"test","version":"1","engine":"0.1.0","entry":"main.kin"}',new Map([['main.kin',src]]),{storage})
    if(!a.ok)throw new Error(a.message)
    text(a.story);const restored=restoreStory(a.program,a.story.serialize(),{storage})
    if(!restored.ok)throw new Error(restored.reason)
    restored.story.choose(0);expect(text(restored.story)).toEqual(['8'])
  })
})
it('executes storage once per actual loop traversal and evaluates each argument once',()=>{
  const set=vi.fn()
  const s=story('~ let n=0\n-> A\n=== A ===\n@storage_set("x"+(n+=1), {n})\n{n}\n* {n<2} [again] -> A\n* [end] -> END',{get:()=>({found:false}),set,remove:()=>{}})
  expect(text(s)).toEqual(['1']);s.choose(0);expect(text(s)).toEqual(['2'])
  expect(set.mock.calls.map(c=>c[0].key)).toEqual(['x1','x2'])
})

it('runs the published cross-playthrough examples through the real entry with zero diagnostics',async()=>{
 const {readFileSync}=await import('node:fs')
 const doc=readFileSync(new URL('../../../docs/reference/kin_spec_draft.md',import.meta.url),'utf8')
 const blocks=[...doc.matchAll(/```kin\n([\s\S]*?)```/g)].map(m=>m[1]!)
 for(const marker of ['@storage_get("clear_count", clear_count)','@storage_get("true_ending_unlocked", true_ending_unlocked)']) {
  const matches=blocks.filter(b=>b.includes(marker));expect(matches).toHaveLength(1)
  const source=matches[0]!,a=analyze([parse(source,'example.kin')]);expect(a.diagnostics).toEqual([])
  if(!a.program)throw new Error('example')
  const values=new Map<string,unknown>(),storage:StorageExecution={get:({key})=>values.has(key)?{found:true,value:values.get(key) as never}:{found:false},set:({key,value})=>{values.set(key,value)},remove:({key})=>{values.delete(key)}}
  const start=resolveStart(a.program,'example.kin')!,s=createStory(a.program,{start,storage})
  text(s);s.choose(0);text(s)
  if(marker.includes('clear_count'))expect(values.get('clear_count')).toBe(1)
  else {expect(values.get('true_ending_unlocked')).toBe(true);const next=createStory(a.program,{start,storage});text(next);expect(next.currentChoices.map(c=>plainText(c.spans))).toContain('进入隐藏章节')}
 }
})

it('restores preamble read dependencies and closures without accessing current storage',()=>{
  const src='~ let profile=null\n@storage_get("profile",profile)\n~ let name=profile.name\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\n~ profile=null\n{name}\n* [next] -> A\n=== A ===\n{greeting()} / {profile===null ? "null" : "wrong"}\n-> END'
  const a=analyze([parse(src,'storage.kin')]);if(!a.program)throw new Error(JSON.stringify(a.diagnostics))
  const storage:StorageExecution={get:vi.fn(()=>({found:true,value:{name:'Alice'}})),set:vi.fn(),remove:vi.fn()}
  const s=createStory(a.program,{start:resolveStart(a.program,'storage.kin')!,storage});expect(text(s)).toEqual(['Alice'])
  const snapshot=JSON.parse(JSON.stringify(s.serialize()))
  const denied:StorageExecution={get:vi.fn(()=>{throw new Error('must not read')}),set:vi.fn(),remove:vi.fn()}
  const restored=restoreStory(a.program,snapshot,{storage:denied});expect(restored).toMatchObject({ok:true})
  if(!restored.ok)throw new Error(restored.reason)
  const again=restoreStory(a.program,JSON.parse(JSON.stringify(restored.story.serialize())),{storage:denied});expect(again.ok).toBe(true)
  if(!again.ok)throw new Error(again.reason)
  again.story.choose(0);expect(text(again.story)).toEqual(['Alice / null'])
  expect(denied.get).not.toHaveBeenCalled();expect(denied.set).not.toHaveBeenCalled();expect(denied.remove).not.toHaveBeenCalled()
})

it('restores non-entry global functions after a storage read that was never traversed',()=>{
  const a=analyze([
    parse('first\n* [go] -> A\n=== A ===\n{greeting()}\n-> END','main.kin'),
    parse('~ let n=0\n@storage_get("x",n)\n~ function greeting(){return "hello"}\n-> END\n=== Unused ===\n-> END','other.kin'),
  ])
  expect(a.diagnostics).toEqual([]);if(!a.program)throw new Error('program')
  const storage:StorageExecution={get:vi.fn(()=>({found:false as const})),set:vi.fn(),remove:vi.fn()}
  const s=createStory(a.program,{start:resolveStart(a.program,'main.kin')!,storage});expect(text(s)).toEqual(['first'])
  const restored=restoreStory(a.program,JSON.parse(JSON.stringify(s.serialize())),{storage})
  expect(restored.ok).toBe(true);if(!restored.ok)throw new Error(restored.reason)
  s.choose(0);expect(text(s)).toEqual(['hello'])
  restored.story.choose(0);expect(text(restored.story)).toEqual(['hello'])
  expect(storage.get).not.toHaveBeenCalled();expect(storage.set).not.toHaveBeenCalled();expect(storage.remove).not.toHaveBeenCalled()
})

it('restores a closure from a nested conditional preamble read without rereading storage',()=>{
  const src='~ let profile={name:"default"}\n@if {true}\n> @if {false}\n>> @storage_get("unused",profile)\n> @else\n>> @storage_get("profile",profile)\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\n~ profile=null\nfirst\n* [go] -> A\n=== A ===\n{greeting()} / {profile===null ? "null" : "wrong"}\n-> END'
  const a=analyze([parse(src,'main.kin')]);expect(a.diagnostics).toEqual([]);if(!a.program)throw new Error('program')
  const storage:StorageExecution={get:vi.fn(()=>({found:true,value:{name:'Alice'}})),set:vi.fn(),remove:vi.fn()}
  const s=createStory(a.program,{start:resolveStart(a.program,'main.kin')!,storage});expect(text(s)).toEqual(['first'])
  expect(storage.get).toHaveBeenCalledTimes(1)
  const denied:StorageExecution={get:vi.fn(()=>{throw new Error('must not read')}),set:vi.fn(),remove:vi.fn()}
  const first=restoreStory(a.program,JSON.parse(JSON.stringify(s.serialize())),{storage:denied})
  expect(first.ok).toBe(true);if(!first.ok)throw new Error(first.reason)
  const again=restoreStory(a.program,JSON.parse(JSON.stringify(first.story.serialize())),{storage:denied})
  expect(again.ok).toBe(true);if(!again.ok)throw new Error(again.reason)
  s.choose(0);expect(text(s)).toEqual(['Alice / null'])
  again.story.choose(0);expect(text(again.story)).toEqual(['Alice / null'])
  expect(denied.get).not.toHaveBeenCalled();expect(denied.set).not.toHaveBeenCalled();expect(denied.remove).not.toHaveBeenCalled()
})

it.each([
  '@input(answer)\n@storage_get("profile",profile)',
  '@input(answer)\n@if {true}\n> @storage_get("profile",profile)',
  '@if {true}\n> @input(answer)\n> @storage_get("profile",profile)',
])('does not initialize entry declarations beyond an unread %s',pauseAndRead=>{
  const src='~ let answer=""\n~ let profile=null\n'+pauseAndRead+'\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\n{greeting()}\n-> END'
  const a=analyze([parse(src,'main.kin')]);expect(a.diagnostics).toEqual([]);if(!a.program)throw new Error('program')
  const storage:StorageExecution={get:vi.fn(()=>({found:true,value:{name:'Alice'}})),set:vi.fn(),remove:vi.fn()}
  const s=createStory(a.program,{start:resolveStart(a.program,'main.kin')!,storage});expect(text(s)).toEqual([])
  const restored=restoreStory(a.program,JSON.parse(JSON.stringify(s.serialize())),{storage})
  expect(restored.ok).toBe(true);if(!restored.ok)throw new Error(restored.reason)
  expect(storage.get).not.toHaveBeenCalled()
  restored.story.submitInput('read');expect(text(restored.story)).toEqual(['Alice'])
  expect(storage.get).toHaveBeenCalledTimes(1)
})

it('does not let an unselected preamble read prevent rebuilding the following closure',()=>{
  const src='~ let profile={name:"default"}\n@if {false}\n> @storage_get("profile",profile)\n~~~\nconst captured=profile.name; function greeting(){return captured}\n~~~\nfirst\n* [go] -> A\n=== A ===\n{greeting()}\n-> END'
  const a=analyze([parse(src,'main.kin')]);expect(a.diagnostics).toEqual([]);if(!a.program)throw new Error('program')
  const s=createStory(a.program,{start:resolveStart(a.program,'main.kin')!});expect(text(s)).toEqual(['first'])
  const restored=restoreStory(a.program,JSON.parse(JSON.stringify(s.serialize())))
  expect(restored.ok).toBe(true);if(!restored.ok)throw new Error(restored.reason)
  restored.story.choose(0);expect(text(restored.story)).toEqual(['default'])
})

it.each([
  {op:'get',command:'@storage_get("x",n)',output:'7',value:7},
  {op:'set',command:'@storage_set("x",3)',output:'0',value:3},
  {op:'remove',command:'@storage_remove("x")',output:'0',value:undefined},
])('executes $op after the choice is made instead of emitting it as a command event',({op,command,output,value})=>{
  const values=new Map<string,JsonValue>([['x',7]]),io:string[]=[]
  const storage:StorageExecution={
    get:({key})=>{io.push('get:'+key);return values.has(key)?{found:true,value:values.get(key)!}:{found:false}},
    set:({key,value})=>{io.push('set:'+key);values.set(key,value)},
    remove:({key})=>{io.push('remove:'+key);values.delete(key)},
  }
  const s=story('~ let n=0\n* [go]\n'+command+'\n{n}\n-> END',storage)
  const events=[];while(s.canContinue)events.push(s.continue())
  expect(events).toEqual([]);expect(io).toEqual([])
  expect(s.currentChoices.map(c=>plainText(c.spans))).toEqual(['go'])
  for(let i=0;i<20;i++)expect(s.canContinue).toBe(false)
  expect(io).toEqual([])
  s.choose(0);expect(text(s)).toEqual([output])
  expect(io).toEqual([op+':x']);expect(values.get('x')).toBe(value)
  for(let i=0;i<20;i++)expect(s.canContinue).toBe(false)
  expect(io).toEqual([op+':x'])
})

it('executes a following storage read when the choice group has no visible choices',()=>{
  const get=vi.fn(()=>({found:true as const,value:7}))
  const s=story('~ let n=0\n* {false} [go]\n@storage_get("x",n)\n{n}\n-> END',{get,set:vi.fn(),remove:vi.fn()})
  expect(text(s)).toEqual(['7']);expect(s.hasEnded).toBe(true);expect(get).toHaveBeenCalledTimes(1)
})

it('reports an unsupported read after a choice only when that choice has been made',()=>{
  const s=story('~ let n=0\n* [go]\n@storage_get("x",n)\n{n}\n-> END')
  expect(s.canContinue).toBe(false)
  s.choose(0);expect(()=>text(s)).toThrow('不支持持久化存储')
})
