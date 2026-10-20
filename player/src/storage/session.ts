import { copyStorageValue, StorageFault } from '@kiny/engine'
import type { JsonValue, StorageBackend, StorageExecution, StorageRead } from '@kiny/engine'
import { createImageStorageBackend } from './localStorage'
import type { StorageImage } from './localStorage'
import { parseStorageTrace } from './trace'
import type { StorageOperation, StorageTrace } from './trace'
export interface StorageSession {
  readonly execution:StorageExecution
  readonly cursor:number
  captureTrace():StorageTrace
  activateLive(backend:StorageBackend):void
}
function same(a:JsonValue,b:JsonValue):boolean {
  if(a===b)return true
  if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const ak=Object.keys(a).sort(),bk=Object.keys(b).sort()
  return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&same((a as Record<string,JsonValue>)[k]!, (b as Record<string,JsonValue>)[k]!))
}
type Request = {site:string;key:string;op:'get'|'set'|'remove';value?:JsonValue}
function session(mode:'live'|'history'|'shadow', history:StorageTrace, backend?:StorageBackend):StorageSession {
  const source=parseStorageTrace(history).entries,executed:StorageOperation[]=[]
  let matching=true
  function perform(request:Request):StorageRead|undefined {
    const value=request.op==='set'?copyStorageValue(request.value):undefined
    const prior=source[executed.length]
    const matches=prior && prior.op===request.op && prior.site===request.site && prior.key===request.key && (prior.op!=='set'||same(prior.value,value!))
    if(mode!=='live'&&matching&&matches) {
      const entry=parseStorageTrace({version:1,entries:[prior]}).entries[0]!
      executed.push(entry)
      if(!entry.outcome.ok)throw new StorageFault(entry.outcome.fault.code,entry.outcome.fault.message)
      if(mode==='shadow') {
        if(entry.op==='set')backend!.set(entry.key,entry.value)
        else if(entry.op==='remove')backend!.remove(entry.key)
      }
      if(entry.op==='get' && 'read' in entry.outcome) { const read=entry.outcome.read;return read.found?{found:true,value:copyStorageValue(read.value)}:{found:false} }
      return undefined
    }
    if(mode==='history')throw new StorageFault('history-mismatch','持久化存储历史不一致，无法安全恢复')
    matching=false
    const base=request.op==='set'?{site:request.site,key:request.key,op:'set' as const,value:value!}:{site:request.site,key:request.key,op:request.op}
    try {
      let read:StorageRead|undefined
      if(request.op==='get') {
        const result=backend!.get(request.key)
        read=result.found?{found:true,value:copyStorageValue(result.value)}:{found:false}
      }else if(request.op==='set')backend!.set(request.key,value!)
      else backend!.remove(request.key)
      executed.push({...base,outcome:read?{ok:true,read}:{ok:true}} as StorageOperation)
      return read?.found?{found:true,value:copyStorageValue(read.value)}:read
    }catch(error) {
      const f=error instanceof StorageFault?error:new StorageFault('unavailable','无法访问持久化存储')
      executed.push({...base,outcome:{ok:false,fault:{code:f.code,message:f.message}}} as StorageOperation)
      throw f
    }
  }
  return {
    execution:{get:request=>perform({...request,op:'get'})!,set:request=>{perform({...request,op:'set'})},remove:request=>{perform({...request,op:'remove'})}},
    get cursor(){return executed.length},
    captureTrace:()=>parseStorageTrace({version:1,entries:executed}),
    activateLive(next){mode='live';backend=next;matching=false},
  }
}
export function createLiveStorageSession(backend:StorageBackend):StorageSession {return session('live',{version:1,entries:[]},backend)}
export function createHistoryStorageSession(trace:StorageTrace):StorageSession {return session('history',trace)}
export function createShadowStorageSession(image:StorageImage,trace:StorageTrace):StorageSession {return session('shadow',trace,createImageStorageBackend(image))}
