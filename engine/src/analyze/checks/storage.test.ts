import { describe, it, expect } from 'vitest'
import { parse } from '../../parser'
import { analyze } from '../index'
function errors(src:string) { return analyze([parse(src,'storage.kin')]).diagnostics.filter(d=>d.severity==='error') }
describe('storage command analysis',()=>{
  it('accepts strict signatures and writable targets',()=>{
    expect(errors('~ let n=7\n@storage_get("", n)\n@storage_set("计数", {n})\n@storage_remove("计数")\n-> END')).toEqual([])
  })
  it.each(['@storage_get("x")','@storage_set("x")','@storage_remove("x",1)','@storage_get("x", "n")','@storage_get("x", n.x)','@storage_get("x", Math)','@storage_get("x", random)','@storage_get("x", missing)'])('rejects invalid call %s',call=>{
    expect(errors(`~ let n=7\n${call}\n-> END`).length).toBeGreaterThan(0)
  })
  it('rejects const while respecting local shadowing',()=>{
    expect(errors('~ const n=1\n@storage_get("x",n)\n-> END').some(d=>d.code==='storage-target')).toBe(true)
    expect(errors('~ const n=1\n-> A\n=== A ===\n~ let n=2\n@storage_get("x",n)\n-> END')).toEqual([])
    expect(errors('~ let n=1\n-> A\n=== A ===\n~ const n=2\n@storage_get("x",n)\n-> END').some(d=>d.code==='storage-target')).toBe(true)
  })
  it('accepts parameters and labels as existing writable bindings',()=>{
    expect(errors('-> A(1)\n=== A(n) ===\n@storage_get("x",n)\n* (seen) [go] -> B\n=== B ===\n@storage_get("x",seen)\n-> END')).toEqual([])
  })
})
