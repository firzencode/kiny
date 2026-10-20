import { StorageFault, encodeStorageRecord, decodeStorageRecord } from '@kiny/engine'
import type { StorageBackend, StorageExecution, StorageFaultCode } from '@kiny/engine'
export type StorageScope = { purpose: 'play' | 'preview'; identity: {kind:'id'|'project'|'title'|'library'; value:string} }
export function resolveStorageScope(purpose:StorageScope['purpose'], id:string|undefined, fallback:{kind:'project'|'title'|'library';value:string}):StorageScope {
  return { purpose, identity: id ? {kind:'id',value:id} : {...fallback} }
}
export function storageKey(scope:StorageScope, key:string):string {
  return 'kiny-storage:' + JSON.stringify([scope.purpose,scope.identity.kind,scope.identity.value,key])
}
function fault(error:unknown):StorageFault {
  if (error instanceof StorageFault) return error
  const quota = typeof error === 'object' && error !== null && 'name' in error && error.name === 'QuotaExceededError'
  return new StorageFault(quota ? 'quota' : 'unavailable', quota ? '持久化存储空间不足' : '无法访问持久化存储')
}
function browserStorage():Storage {
  if (typeof globalThis.localStorage === 'undefined') throw new StorageFault('unsupported','当前环境不支持持久化存储')
  return globalThis.localStorage
}
function checkKey(key:string):void {
  if(typeof key !== 'string') throw new StorageFault('invalid-key','持久化键必须是字符串')
}
export function createLocalStorageBackend(scope:StorageScope, getStorage:()=>Storage=browserStorage):StorageBackend {
  return {
    get(key) { checkKey(key);try { return decodeStorageRecord(getStorage().getItem(storageKey(scope,key))) }catch(e){throw fault(e)} },
    set(key,value) { checkKey(key);const raw=encodeStorageRecord(value);try{getStorage().setItem(storageKey(scope,key),raw)}catch(e){throw fault(e)} },
    remove(key) { checkKey(key);try{getStorage().removeItem(storageKey(scope,key))}catch(e){throw fault(e)} },
  }
}
export type StorageImage = {records:ReadonlyMap<string,string>;fault?:{code:StorageFaultCode;message:string}}
export function captureStorageImage(scope:StorageScope, getStorage:()=>Storage=browserStorage):StorageImage {
  const records=new Map<string,string>()
  try {
    const storage=getStorage()
    for(let i=0;i<storage.length;i++) {
      const key=storage.key(i)
      if(!key?.startsWith('kiny-storage:')) continue
      let tuple:unknown
      try { tuple=JSON.parse(key.slice('kiny-storage:'.length)) }catch { continue }
      if(!Array.isArray(tuple)||tuple.length!==4||tuple[0]!==scope.purpose||tuple[1]!==scope.identity.kind||tuple[2]!==scope.identity.value||typeof tuple[3]!=='string') continue
      const raw=storage.getItem(key)
      if(raw!==null) records.set(tuple[3],raw)
    }
    return {records}
  }catch(e){const f=fault(e);return {records,fault:{code:f.code,message:f.message}}}
}
export function createImageStorageBackend(image:StorageImage):StorageBackend {
  const records=new Map(image.records)
  function check(key:string):void { checkKey(key);if(image.fault)throw new StorageFault(image.fault.code,image.fault.message) }
  return {
    get(key){check(key);return decodeStorageRecord(records.get(key)??null)},
    set(key,value){check(key);records.set(key,encodeStorageRecord(value))},
    remove(key){check(key);records.delete(key)},
  }
}
/** Library identity is a stable fallback; ephemeral imports must supply a manifest id. */
export function createLibraryStorage(id:string|undefined,libraryId?:string):StorageBackend {
  if(id)return createLocalStorageBackend(resolveStorageScope('play',id,{kind:'library',value:''}))
  if(libraryId)return createLocalStorageBackend(resolveStorageScope('play',undefined,{kind:'library',value:libraryId}))
  const unsupported=():never=>{throw new StorageFault('unsupported','此作品不支持持久化存储，请先为作品提供稳定 id')}
  return {get:unsupported,set:unsupported,remove:unsupported}
}

/** Snapshot hosts need live I/O binding without retaining an unused replay trace. */
export function createStorageExecution(backend:StorageBackend):StorageExecution {
  return {get:({key})=>backend.get(key),set:({key,value})=>backend.set(key,value),remove:({key})=>backend.remove(key)}
}
