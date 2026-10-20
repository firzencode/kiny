import { copyStorageValue, StorageFault } from '@kiny/engine'
import type { JsonValue, StorageRead, StorageFaultCode } from '@kiny/engine'
type Failure = {ok:false;fault:{code:StorageFaultCode;message:string}}
export type StorageOperation = {site:string;key:string} & (
  | {op:'get';outcome:{ok:true;read:StorageRead}|Failure}
  | {op:'set';value:JsonValue;outcome:{ok:true}|Failure}
  | {op:'remove';outcome:{ok:true}|Failure}
)
export type StorageTrace = {version:1;entries:StorageOperation[]}
const codes:readonly string[]=['unsupported','unavailable','quota','corrupt','invalid-key','invalid-value','history-mismatch']
function record(v:unknown):Record<string,unknown> {
  if(!v||typeof v!=='object'||Array.isArray(v))throw new Error('object required')
  return v as Record<string,unknown>
}
export function parseStorageTrace(raw:unknown):StorageTrace {
  try {
    const data=record(copyStorageValue(raw))
    if(data.version!==1||!Array.isArray(data.entries))throw new Error('version')
    const entries:StorageOperation[]=data.entries.map(rawEntry=>{
      const e=record(rawEntry),out=record(e.outcome)
      if(typeof e.site!=='string'||typeof e.key!=='string'||!['get','set','remove'].includes(String(e.op)))throw new Error('operation')
      let outcome:Failure|{ok:true}|{ok:true;read:StorageRead}
      if(out.ok===false) {
        const f=record(out.fault)
        if(typeof f.code!=='string'||!codes.includes(f.code)||typeof f.message!=='string')throw new Error('fault')
        outcome={ok:false,fault:{code:f.code as StorageFaultCode,message:f.message}}
      }else if(out.ok===true) {
        if(e.op==='get') {
          const read=record(out.read)
          if(read.found===false)outcome={ok:true,read:{found:false}}
          else if(read.found===true && Object.hasOwn(read,'value'))outcome={ok:true,read:{found:true,value:copyStorageValue(read.value)}}
          else throw new Error('read')
        }else outcome={ok:true}
      }else throw new Error('outcome')
      const base={site:e.site,key:e.key}
      if(e.op==='set')return {...base,op:'set',value:copyStorageValue(e.value),outcome} as StorageOperation
      if(e.op==='remove')return {...base,op:'remove',outcome} as StorageOperation
      return {...base,op:'get',outcome} as StorageOperation
    })
    return {version:1,entries}
  }catch {throw new StorageFault('corrupt','持久化存储历史损坏或版本不受支持')}
}
