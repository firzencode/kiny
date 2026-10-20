import { describe, it, expect } from 'vitest'
import { createLocalStorageBackend, resolveStorageScope, storageKey, captureStorageImage, createImageStorageBackend } from './localStorage'
const scope = resolveStorageScope('play', 'work-a', { kind: 'title', value: '作品' })
function memory(): Storage {
  const map = new Map<string, string>()
  return { get length() { return map.size }, key: n => [...map.keys()][n] ?? null,
    getItem: k => map.get(k) ?? null, setItem: (k,v) => { map.set(k,v) }, removeItem: k => { map.delete(k) }, clear: () => map.clear() }
}
describe('scoped browser storage', () => {
  it('isolates identity types, purposes and exact author keys', () => {
    const data = memory(), backend = createLocalStorageBackend(scope, () => data)
    expect(scope.identity).toEqual({kind:'id',value:'work-a'})
    for (const key of ['', '中文', ' x ', 'x', '[",]']) backend.set(key, key)
    expect(data.length).toBe(5)
    expect(backend.get(' x ')).toEqual({ found: true, value: ' x ' })
    const preview = resolveStorageScope('preview', 'work-a', {kind:'project',value:'/p'})
    expect(createLocalStorageBackend(preview, () => data).get('x')).toEqual({found:false})
    expect(storageKey(scope,'x')).toBe('kiny-storage:["play","id","work-a","x"]')
    const title = resolveStorageScope('play', undefined, {kind:'title',value:'work-a'})
    expect(storageKey(scope,'x')).not.toBe(storageKey(title,'x'))
    backend.remove('missing'); backend.remove('中文'); expect(backend.get('中文')).toEqual({found:false})
    expect(backend.get('')).toEqual({found:true,value:''})
  })
  it('does not alias stored values or overwrite corrupted bytes on read', () => {
    const data=memory(), backend=createLocalStorageBackend(scope,()=>data), v=[1]
    backend.set('v',v); v.push(2)
    const read=backend.get('v'); if(read.found) (read.value as number[]).push(3)
    expect(backend.get('v')).toEqual({found:true,value:[1]})
    data.setItem(storageKey(scope,'bad'),'{"version":99,"value":0}')
    expect(()=>backend.get('bad')).toThrow()
    expect(data.getItem(storageKey(scope,'bad'))).toBe('{"version":99,"value":0}')
    backend.set('bad',null); expect(backend.get('bad')).toEqual({found:true,value:null})
  })
  it('accesses storage lazily and reports access failures for every operation', () => {
    let calls=0
    const backend=createLocalStorageBackend(scope,()=>{calls++;throw new DOMException('denied','SecurityError')})
    expect(calls).toBe(0)
    for(const op of [()=>backend.get('x'),()=>backend.set('x',1),()=>backend.remove('x')]) {
      try { op(); throw new Error('expected failure') } catch(e) { expect(e).toMatchObject({code:'unavailable'}) }
    }
    expect(calls).toBe(3)
  })
  it('reports quota without changing old data', () => {
    const data=memory(); data.setItem(storageKey(scope,'x'),'old')
    data.setItem=()=>{throw new DOMException('full','QuotaExceededError')}
    const backend=createLocalStorageBackend(scope,()=>data)
    expect(()=>backend.set('x',1)).toThrow()
    try {backend.set('x',1)}catch(e){expect(e).toMatchObject({code:'quota'})}
    expect(data.getItem(storageKey(scope,'x'))).toBe('old')
  })
  it('captures only this scope and keeps shadow writes private', () => {
    const data=memory(), backend=createLocalStorageBackend(scope,()=>data)
    backend.set('x',1);data.setItem(storageKey(scope,'bad'),'bad');data.setItem('settings','keep')
    data.setItem('kiny-storage:["play","id","other","x"]','other')
    const image=captureStorageImage(scope,()=>data), shadow=createImageStorageBackend(image)
    expect(image.records.size).toBe(2)
    expect(shadow.get('x')).toEqual({found:true,value:1}); expect(()=>shadow.get('bad')).toThrow()
    shadow.set('x',2);shadow.remove('bad')
    expect(backend.get('x')).toEqual({found:true,value:1}); expect(data.getItem(storageKey(scope,'bad'))).toBe('bad')
    expect(createImageStorageBackend(image).get('x')).toEqual({found:true,value:1})
  })
})
