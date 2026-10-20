import {StorageFault} from '@kiny/engine'
import type {StorageBackend,ValidatedProgram} from '@kiny/engine'
import {captureStorageImage,createLocalStorageBackend,createLiveStorageSession,createShadowStorageSession,replayToStory} from '@kiny/player'
import type {StorageScope,StorageImage,StorageSession,InteractionStep,ResolveAsset,ReplayToStoryResult} from '@kiny/player'
export interface PreviewStorageRun {
  readonly backend:StorageBackend
  readonly baseline:StorageImage
  readonly active:boolean
  started:boolean
  live:StorageSession
  forkShadow():StorageSession
  invalidate():void
}
export function createPreviewStorageRun(scope:StorageScope):PreviewStorageRun {
  const physical=createLocalStorageBackend(scope),baseline=captureStorageImage(scope)
  let active=true
  const check=()=>{if(!active)throw new StorageFault('unavailable','预览会话已结束')}
  const backend:StorageBackend={get(key){check();return physical.get(key)},set(key,value){check();physical.set(key,value)},remove(key){check();physical.remove(key)}}
  const run:PreviewStorageRun={backend,baseline,get active(){return active},started:false,live:createLiveStorageSession(backend),forkShadow(){return createShadowStorageSession(baseline,run.live.captureTrace())},invalidate(){active=false}}
  return run
}
/** Reconstruct privately, then grant only subsequent user interaction real I/O. */
export function restorePreviewStory(program:ValidatedProgram,start:string,seed:number,seq:InteractionStep[],resolve:ResolveAsset,run:PreviewStorageRun):ReplayToStoryResult {
 const result=replayToStory(program,start,seed,seq,resolve,{shadow:{image:run.baseline,trace:run.live.captureTrace()}})
 run.live=result.storageSession!;run.started=true
 if(!result.failure)run.live.activateLive(run.backend)
 return result
}
