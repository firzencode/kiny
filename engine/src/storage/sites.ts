import type { ValidatedProgram } from '../analyze/types'
import type { Command, ContentBlock } from '../parser/ast'
const cache = new WeakMap<ValidatedProgram, WeakMap<Command,string>>()
/** Narrative edits must not change a storage command's historical identity. */
export function buildStorageSiteMap(program:ValidatedProgram):WeakMap<Command,string> {
  const cached=cache.get(program);if(cached)return cached
  const sites=new WeakMap<Command,string>()
  function walk(block:ContentBlock,path:unknown[]):void {
    let storage=0, control=0
    for(const el of block) {
      if(el.kind==='command' && ['storage_get','storage_set','storage_remove'].includes(el.name)) {
        sites.set(el,JSON.stringify([...path,'storage',storage++,el.name,el.name==='storage_get'?el.args[1]:null]))
      }else if(el.kind==='conditional') {
        const group=control++
        el.branches.forEach((b,i)=>walk(b.body,[...path,'if',group,i]))
      }else if(el.kind==='choiceGroup') {
        const group=control++
        el.choices.forEach((c,i)=>walk(c.body,[...path,'choice',group,i]))
      }
    }
  }
  for(const file of program.files) {
    walk(file.preamble,[file.path,'opening'])
    for(const knot of file.knots) {
      walk(knot.body,[file.path,knot.name])
      for(const stitch of knot.stitches)walk(stitch.body,[file.path,knot.name,stitch.name])
    }
  }
  cache.set(program,sites);return sites
}

/** Whether a program contains native storage commands, including nested branches. */
export function usesStorage(program:ValidatedProgram):boolean {
 const block=(body:ContentBlock):boolean=>body.some(e=>e.kind==='command'?['storage_get','storage_set','storage_remove'].includes(e.name):e.kind==='choiceGroup'?e.choices.some(c=>block(c.body)):e.kind==='conditional'?e.branches.some(b=>block(b.body)):false)
 return program.files.some(f=>block(f.preamble)||f.knots.some(k=>block(k.body)||k.stitches.some(s=>block(s.body))))
}
