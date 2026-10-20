import { describe, it, expect, vi } from 'vitest'
import { StorageFault } from '@kiny/engine'
import { createLiveStorageSession, createHistoryStorageSession, createShadowStorageSession } from './session'
import { createImageStorageBackend } from './localStorage'
function backend() {return createImageStorageBackend({records:new Map([['count','{"version":1,"value":0}']])})}
const g0={site:'g0',key:'count'},g1={site:'g1',key:'count'},g2={site:'g2',key:'count'}
describe('storage execution sessions',()=>{
 it('replays historical reads with zero backend calls',()=>{
  const b=backend(),live=createLiveStorageSession(b)
  expect(live.execution.get(g0)).toEqual({found:true,value:0});live.execution.set({site:'s',key:'count',value:1})
  expect(live.execution.get(g1)).toEqual({found:true,value:1});live.execution.remove({site:'r',key:'count'});expect(live.execution.get(g2)).toEqual({found:false})
  const trace=live.captureTrace();expect(trace.entries).toHaveLength(5)
  b.set('count',5)
  const get=vi.spyOn(b,'get'),set=vi.spyOn(b,'set'),remove=vi.spyOn(b,'remove')
  const history=createHistoryStorageSession(trace)
  expect(history.execution.get(g0)).toEqual({found:true,value:0});history.execution.set({site:'s',key:'count',value:1})
  expect(history.execution.get(g1)).toEqual({found:true,value:1});history.execution.remove({site:'r',key:'count'});expect(history.execution.get(g2)).toEqual({found:false})
  expect(history.cursor).toBe(5);expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled()
  history.activateLive(b);expect(history.execution.get({site:'new',key:'count'})).toEqual({found:true,value:5});history.execution.set({site:'end',key:'count',value:6});expect(b.get('count')).toEqual({found:true,value:6})
  expect(trace.entries).toHaveLength(5)
 })
 it('rejects missing or mismatched history rather than contacting current storage',()=>{
  const b=backend(),live=createLiveStorageSession(b);live.execution.set({site:'s',key:'count',value:{a:1,b:2}})
  const trace=live.captureTrace()
  for(const request of [{site:'wrong',key:'count',value:{a:1,b:2}},{site:'s',key:'other',value:{a:1,b:2}},{site:'s',key:'count',value:3}])expect(()=>createHistoryStorageSession(trace).execution.set(request)).toThrow()
  const h=createHistoryStorageSession(trace);h.execution.set({site:'s',key:'count',value:{b:2,a:1}})
  expect(()=>h.execution.get(g0)).toThrow()
  expect(()=>createHistoryStorageSession({version:1,entries:[]}).execution.remove(g0)).toThrow()
 })
 it('records and rethrows original failure without retry',()=>{
  const set=vi.fn(()=>{throw new StorageFault('quota','full')})
  const live=createLiveStorageSession({get:()=>({found:false}),set,remove:()=>{}})
  expect(()=>live.execution.set({site:'s',key:'x',value:1})).toThrow('full')
  const h=createHistoryStorageSession(live.captureTrace());expect(()=>h.execution.set({site:'s',key:'x',value:1})).toThrow('full')
  expect(set).toHaveBeenCalledTimes(1)
 })
 it('replays successful mutations into shadow image and never flushes them',()=>{
  const b=backend(),live=createLiveStorageSession(b);live.execution.set({site:'s',key:'count',value:1})
  const shadow=createShadowStorageSession({records:new Map([['count','{"version":1,"value":0}']])},live.captureTrace())
  shadow.execution.set({site:'s',key:'count',value:1})
  expect(shadow.execution.get({site:'inserted',key:'count'})).toEqual({found:true,value:1})
  shadow.execution.set({site:'shadow',key:'count',value:9});expect(b.get('count')).toEqual({found:true,value:1})
  shadow.activateLive(b);expect(b.get('count')).toEqual({found:true,value:1})
  expect(shadow.execution.get({site:'forward',key:'count'})).toEqual({found:true,value:1})
 })
})
it('copies each loop read separately and protects the captured history from returned values',()=>{
 const b=backend();b.set('count',[1]);const live=createLiveStorageSession(b)
 live.execution.get(g0);b.set('count',[2]);live.execution.get(g0)
 const history=createHistoryStorageSession(live.captureTrace())
 const first=history.execution.get(g0);if(first.found)(first.value as number[]).push(9)
 expect(history.execution.get(g0)).toEqual({found:true,value:[2]})
 expect(history.captureTrace().entries[0]).toMatchObject({outcome:{read:{value:[1]}}})
})
