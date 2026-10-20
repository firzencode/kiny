import {beforeEach,it,expect,vi} from 'vitest'
import {render,screen,waitFor,fireEvent} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {App} from './App'
import {buildStory} from './load/buildStory'
import {savesKey,listSaves,writeSave} from './load/saves'
import {createViewerStorage,storageSaveFields} from './load/storage'
import {advance,initialState} from '@kiny/player'
const meta={name:'storage demo',id:'storage-demo-a',version:'1',engine:'0.1.0',entry:'main.kin'}
const source='~ let clear_count=0\n@step_mode("line")\n@text_speed(0)\n@text_fade(0)\n@storage_get("clear_count",clear_count)\n已通关 {clear_count} 次\n* [通关] -> 结局\n=== 结局 ===\n@storage_get("clear_count",clear_count)\n~ clear_count+=1\n@storage_set("clear_count",clear_count)\n已完成\n-> END'
vi.mock('./load/loadStory')
import {loadStory} from './load/loadStory'
function loaded(src=source){const r=buildStory(JSON.stringify(meta),new Map([['main.kin',src]]),'',1);if(!r.ok)throw new Error(r.message);return r}
beforeEach(()=>{localStorage.clear();vi.mocked(loadStory).mockImplementation(async()=>loaded());window.HTMLMediaElement.prototype.play=vi.fn().mockResolvedValue(undefined);window.HTMLMediaElement.prototype.pause=vi.fn()})
const clickContent=(container:HTMLElement)=>fireEvent.click(container.querySelector('.player-content')!)
it('loads old variables without rolling back the completed run',async()=>{
 const user=userEvent.setup(),{container}=render(<App/>),backend=createViewerStorage(meta)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText('已通关 0 次');clickContent(container)
 await screen.findByRole('button',{name:'通关'})
 await user.click(screen.getByRole('button',{name:'存档 / 读档'}));await user.click(screen.getByRole('button',{name:'＋ 存档当前进度'}));await user.click(screen.getByRole('button',{name:'关闭'}))
 await user.click(screen.getByRole('button',{name:'通关'}));await waitFor(()=>expect(backend.get('clear_count')).toEqual({found:true,value:1}))
 clickContent(container);await user.click(screen.getByRole('button',{name:'重新开始'}));await screen.findByText('已通关 1 次');clickContent(container)
 await user.click(screen.getByRole('button',{name:'存档 / 读档'}))
 const manual=listSaves(savesKey(meta.id,meta.name)).find(s=>s.kind==='manual')!
 const row=screen.getByText(manual.meta.label,{selector:'.saves-label'}).closest('li')!
 fireEvent.click(row.querySelector('.saves-load')!)
 await screen.findByText('已通关 0 次');expect(backend.get('clear_count')).toEqual({found:true,value:1})
 await user.click(screen.getByRole('button',{name:'通关'}));await waitFor(()=>expect(backend.get('clear_count')).toEqual({found:true,value:2}))
})
it('restores a mid-paragraph save before the hidden future write',async()=>{
 vi.mocked(loadStory).mockImplementation(async()=>loaded('~ let n=0\n@step_mode("line")\n@text_speed(0)\n@text_fade(0)\nfirst\n@storage_set("future",1)\nsecond\n-> END'))
 const user=userEvent.setup(),view=render(<App/>),backend=createViewerStorage(meta)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText('first')
 await user.click(screen.getByRole('button',{name:'存档 / 读档'}));await user.click(screen.getByRole('button',{name:'＋ 存档当前进度'}))
 const saved=listSaves(savesKey(meta.id,meta.name)).find(s=>s.kind==='manual')!
 writeSave(savesKey(meta.id,meta.name),{...saved,id:'auto',kind:'auto'});view.unmount()
 const next=render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText('first')
 expect(backend.get('future')).toEqual({found:false});clickContent(next.container)
 await waitFor(()=>expect(backend.get('future')).toEqual({found:true,value:1}))
})
it('preserves a failed auto restore instead of overwriting it with a fresh run',async()=>{
 const key=savesKey(meta.id,meta.name),bad={id:'auto',kind:'auto' as const,seed:1,seq:[],meta:{timestamp:1,label:'bad'},storage:{version:99}}
 writeSave(key,bad);const original=localStorage.getItem(key)
 const user=userEvent.setup();render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}))
 await screen.findByText(/持久化存储.*(损坏|支持)/)
 expect(localStorage.getItem(key)).toBe(original);expect(createViewerStorage(meta).get('clear_count')).toEqual({found:false})
})
it('does not invent history for a legacy auto save that reaches a storage command',async()=>{
 const key=savesKey(meta.id,meta.name)
 writeSave(key,{id:'auto',kind:'auto',seed:1,seq:[],meta:{timestamp:1,label:'legacy'}})
 const original=localStorage.getItem(key),user=userEvent.setup();render(<App/>)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText(/存储历史不一致/)
 expect(localStorage.getItem(key)).toBe(original);expect(createViewerStorage(meta).get('clear_count')).toEqual({found:false})
})
it('refresh after the opening preserves already executed writes and restores visible text',async()=>{
 vi.mocked(loadStory).mockImplementation(async()=>loaded('~ let n=0\n@step_mode("line")\n@text_speed(0)\n@text_fade(0)\n@storage_get("opening",n)\n~ n+=1\n@storage_set("opening",n)\nfirst\n@storage_set("future",1)\nsecond\n-> END'))
 const user=userEvent.setup(),first=render(<App/>),backend=createViewerStorage(meta)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText('first')
 expect(backend.get('opening')).toEqual({found:true,value:1});first.unmount()
 render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText('first')
 expect(backend.get('opening')).toEqual({found:true,value:1});expect(backend.get('future')).toEqual({found:false})
})

it.each(['@storage_get("bad",n)','~ n=null.name'])('refresh after a successful write and %s never repeats that write',async ending=>{
 vi.mocked(loadStory).mockImplementation(async()=>loaded('~ let n=0\n@storage_get("count",n)\n~ n+=1\n@storage_set("count",n)\n'+ending+'\n-> END'))
 const backend=createViewerStorage(meta)
 // A malformed physical record makes the final get fail after count was written.
 const {storageKey,resolveStorageScope}=await import('@kiny/player')
 localStorage.setItem(storageKey(resolveStorageScope('play',meta.id,{kind:'title',value:meta.name}),'bad'),'broken')
 const user=userEvent.setup(),first=render(<App/>)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await screen.findByText(/(记录损坏|JS 执行错误)/)
 expect(backend.get('count')).toEqual({found:true,value:1})
 const auto=listSaves(savesKey(meta.id,meta.name)).find(s=>s.kind==='auto')!
 expect((auto.storage as {trace:{entries:unknown[]}}).trace.entries.length).toBeGreaterThanOrEqual(2)
 first.unmount();backend.set('bad',7)
 render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}))
 await screen.findByText(/(记录损坏|JS 执行错误)/)
 expect(backend.get('count')).toEqual({found:true,value:1})
 expect(screen.getByRole('button',{name:'重新开始'})).toBeInTheDocument()
})

function recoverySaves(){
 const a=loaded().value;advance(a.story,initialState,n=>n)
 const key=savesKey(meta.id,meta.name)
 const good={id:'manual-good',kind:'manual' as const,seed:1,seq:[],meta:{timestamp:1,label:'safe manual'},...storageSaveFields(a.story,a.storageSession,true)}
 const bad={id:'auto',kind:'auto' as const,seed:1,seq:[],meta:{timestamp:2,label:'bad auto'},storage:{version:99}}
 writeSave(key,good);writeSave(key,bad)
 return {key,good,bad}
}
it('failed auto recovery retries and can load another save without replacing the auto',async()=>{
 const {key}=recoverySaves(),backend=createViewerStorage(meta);backend.set('clear_count',5)
 const original=localStorage.getItem(key),user=userEvent.setup();render(<App/>)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}))
 await user.click(await screen.findByRole('button',{name:'重试续读'}))
 expect(localStorage.getItem(key)).toBe(original);expect(backend.get('clear_count')).toEqual({found:true,value:5})
 await user.click(screen.getByRole('button',{name:'存档 / 读档'}))
 expect(screen.queryByRole('button',{name:'＋ 存档当前进度'})).toBeNull()
 const row=screen.getByText('safe manual').closest('li')!;await user.click(row.querySelector('.saves-load')!)
 await screen.findByText('已通关 0 次')
 expect(localStorage.getItem(key)).toBe(original);expect(backend.get('clear_count')).toEqual({found:true,value:5})
})
it('failed auto restart changes nothing on cancel and replaces only the auto on confirmation',async()=>{
 const {key,good}=recoverySaves(),backend=createViewerStorage(meta);backend.set('clear_count',7)
 const original=localStorage.getItem(key),user=userEvent.setup();render(<App/>)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await user.click(await screen.findByRole('button',{name:'重新开始'}))
 await screen.findByText('重新开始将覆盖当前自动存档。手动存档和跨周目数据会保留。')
 await user.click(screen.getByRole('button',{name:'取消'}))
 expect(localStorage.getItem(key)).toBe(original);expect(backend.get('clear_count')).toEqual({found:true,value:7})
 await user.click(screen.getByRole('button',{name:'重新开始'}));await user.click(screen.getByRole('button',{name:'确认重新开始'}))
 await screen.findByText('已通关 7 次')
 expect(listSaves(key).find(s=>s.id==='manual-good')).toEqual(good)
 expect(listSaves(key).find(s=>s.id==='auto')?.storage).toMatchObject({version:1})
 expect(backend.get('clear_count')).toEqual({found:true,value:7})
})
it('failed auto can be deleted using the existing two-click confirmation',async()=>{
 const {key}=recoverySaves(),original=localStorage.getItem(key),user=userEvent.setup();render(<App/>)
 await user.click(await screen.findByRole('button',{name:'开始阅读'}));await user.click(await screen.findByRole('button',{name:'存档 / 读档'}))
 const row=screen.getByText('bad auto').closest('li')!
 await user.click(row.querySelector('.saves-del')!);expect(localStorage.getItem(key)).toBe(original)
 await user.click(screen.getByRole('button',{name:'确定删除?'}));expect(listSaves(key).map(s=>s.id)).toEqual(['manual-good'])
 await user.click(screen.getByRole('button',{name:'关闭'}));await user.click(screen.getByRole('button',{name:'重试续读'}))
 await screen.findByText('已通关 0 次')
})
it.each([{meta:{timestamp:2,label:'damaged auto'},label:'damaged auto'},{meta:null,label:'损坏的自动存档'}])('recognizes a damaged auto ($label) and deletes only that record on confirmation',async({meta:badMeta,label})=>{
 const {key,good}=recoverySaves(),bad={id:'auto',kind:'auto',seed:1,seq:null,meta:badMeta}
 const unknownManual={id:'damaged-manual',kind:'manual',seq:null,extra:'preserve'}
 const original=JSON.stringify([good,unknownManual,bad]);localStorage.setItem(key,original)
 const user=userEvent.setup();render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}))
 await screen.findByRole('button',{name:'重试续读'});expect(localStorage.getItem(key)).toBe(original)
 await user.click(screen.getByRole('button',{name:'存档 / 读档'}))
 const row=screen.getByText(label).closest('li')!;await user.click(row.querySelector('.saves-load')!)
 expect(localStorage.getItem(key)).toBe(original)
 await user.click(row.querySelector('.saves-del')!);expect(localStorage.getItem(key)).toBe(original)
 await user.click(screen.getByRole('button',{name:'确定删除?'}))
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual([good,unknownManual])
})
it('preserves an unreadable save list and legacy records instead of starting or migrating',async()=>{
 const key=savesKey(meta.id,meta.name),legacy='kiny-progress:storage demo@1',original='{not json'
 localStorage.setItem(key,original);localStorage.setItem(legacy,JSON.stringify({seed:1,seq:[]}))
 const user=userEvent.setup();render(<App/>);await user.click(await screen.findByRole('button',{name:'开始阅读'}))
 await screen.findByText(/存档列表.*损坏/)
 expect(localStorage.getItem(key)).toBe(original);expect(localStorage.getItem(legacy)).not.toBeNull()
 expect(screen.queryByRole('button',{name:'重新开始'})).toBeNull()
 expect(createViewerStorage(meta).get('clear_count')).toEqual({found:false})
 await user.click(screen.getByRole('button',{name:'重试续读'}));expect(localStorage.getItem(key)).toBe(original)
})
