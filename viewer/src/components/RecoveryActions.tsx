import { useState } from 'react'
import { deleteSave, listSaves, readAutoSave, type ViewerSave } from '../load/saves'
import { SavesPanel } from './SavesPanel'
import { ViewerBar } from './ViewerBar'

type RecoverySave=ViewerSave|{id:string;kind:'auto';meta:{label:string;timestamp:number|null};corrupt:true}
function recoverySaves(key:string):RecoverySave[] {
  const saves=listSaves(key),auto=readAutoSave(key)
  return auto.kind==='corrupt-auto'?[{id:'auto',kind:'auto',meta:auto.meta,corrupt:true},...saves]:saves
}

/** Automatic recovery failed: reader actions are explicit; no fresh run starts here. */
export function RecoveryActions({saveKey,title,onLoadSave,onRestart}:{
  saveKey:string
  title:string
  onLoadSave:(save:ViewerSave)=>string|null
  onRestart:()=>void
}) {
  const [panelOpen,setPanelOpen]=useState(false)
  const [saves,setSaves]=useState<RecoverySave[]>([])
  const [notice,setNotice]=useState<string|null>(null)
  const [confirmRestart,setConfirmRestart]=useState(false)
  const openPanel=()=>{setSaves(recoverySaves(saveKey));setNotice(null);setPanelOpen(true)}
  const remove=(id:string)=>{
    const ok=deleteSave(saveKey,id)
    setSaves(recoverySaves(saveKey));setNotice(ok?null:'删除失败，请稍后重试')
  }
  return <>
    <ViewerBar title={title} onOpenSaves={openPanel} onRestart={()=>setConfirmRestart(true)}/>
    {panelOpen && <SavesPanel saves={saves} onLoad={save=>setNotice('corrupt' in save?'自动存档已损坏，无法读取。':onLoadSave(save))} onDelete={remove} onClose={()=>setPanelOpen(false)} notice={notice}/>}
    {confirmRestart && <div className="saves-overlay" onClick={()=>setConfirmRestart(false)}>
      <div className="saves-panel" role="alertdialog" aria-modal="true" aria-labelledby="restart-title" onClick={e=>e.stopPropagation()}>
        <div className="saves-head"><h2 id="restart-title">重新开始</h2></div>
        <p>重新开始将覆盖当前自动存档。手动存档和跨周目数据会保留。</p>
        <button className="saves-load" onClick={()=>setConfirmRestart(false)}>取消</button>
        <button className="saves-new" onClick={onRestart}>确认重新开始</button>
      </div>
    </div>}
  </>
}
