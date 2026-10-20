import {parseStoryReplayPoint, StorageFault} from '@kiny/engine'
import type {KinyMeta,StorageBackend,StoryReplayPoint} from '@kiny/engine'
import {createLocalStorageBackend,resolveStorageScope,parseStorageTrace} from '@kiny/player'
import type {StorageTrace,StorageSession} from '@kiny/player'
export type ViewerStorageSnapshot={version:1;trace:StorageTrace;checkpoint:StoryReplayPoint;failed?:true}
export function createViewerStorage(meta:Pick<KinyMeta,'id'|'name'>):StorageBackend {
 return createLocalStorageBackend(resolveStorageScope('play',meta.id,{kind:'title',value:meta.name}))
}
export function parseViewerStorageSnapshot(raw:unknown):ViewerStorageSnapshot {
 try {
  if(!raw||typeof raw!=='object'||(raw as {version?:unknown}).version!==1)throw new Error('version')
  const o=raw as Record<string,unknown>
  if(o.failed!==undefined && o.failed!==true)throw new Error('failed')
  return {version:1,trace:parseStorageTrace(o.trace),checkpoint:parseStoryReplayPoint(o.checkpoint),...(o.failed?{failed:true as const}:{})}
 }catch {throw new StorageFault('corrupt','持久化存储历史损坏或版本不受支持')}
}
export { usesStorage } from '@kiny/engine'
export function storageSaveFields(story:{captureReplayPoint():StoryReplayPoint},session:StorageSession,enabled:boolean,failed=false):{storage?:ViewerStorageSnapshot} {
 return enabled?{storage:{version:1,trace:session.captureTrace(),checkpoint:story.captureReplayPoint(),...(failed?{failed:true as const}:{})}}:{}
}
