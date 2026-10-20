import type { ProjectFile, ContentBlock } from '../../parser/ast'
import type { Diagnostic, SymbolTable } from '../types'
import { ASCII_IDENT, BUILTINS, JS_GLOBALS, RESERVED_NAMES } from '../constants'
import { visitBlockTree } from '../../parser/visit'
export function checkStorageTargets(files:ProjectFile[], table:SymbolTable):Diagnostic[] {
  const out:Diagnostic[]=[]
  const walk=(block:ContentBlock,file:string,knot?:string)=>visitBlockTree<void>(block,undefined,{element(el){
    if(el.kind!=='command'||el.name!=='storage_get'||el.args.length!==2)return
    const name=el.args[1]!,local=knot!==undefined && (table.locals.get(knot)?.has(name)??false)
    const declared=local||table.globals.has(name)||table.labelSet.has(name)
    const readonly=local ? table.readonlyLocals?.get(knot!)?.has(name) : table.readonlyGlobals?.has(name)
    if(!ASCII_IDENT.test(name)||BUILTINS.has(name)||JS_GLOBALS.has(name)||RESERVED_NAMES.has(name)||!declared||readonly)out.push({severity:'error',code:'storage-target',message:'@storage_get 的目标必须是已声明、可写的裸变量名',file,line:el.line})
  }})
  for(const file of files){walk(file.preamble,file.path);for(const knot of file.knots){walk(knot.body,file.path,knot.name);for(const st of knot.stitches)walk(st.body,file.path,knot.name)}}
  return out
}
