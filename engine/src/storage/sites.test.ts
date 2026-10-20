import { it, expect } from 'vitest'
import { parse, analyze } from '../index'
import type { Command } from '../index'
import { buildStorageSiteMap } from './sites'
function sites(src:string) {
 const a=analyze([parse('~ let n=0\n'+src+'\n-> END','main.kin')]);if(!a.program)throw new Error(JSON.stringify(a.diagnostics))
 const map=buildStorageSiteMap(a.program),file=a.program.files[0]!
 return file.preamble.filter((e):e is Command=>e.kind==='command').map(e=>map.get(e))
}
it('keeps sites stable when only narrative and comments change',()=>{
 expect(sites('@storage_set("x",1)\n@storage_get("x",n)')).toEqual(sites('新正文\n//comment\n@storage_set("x",1)\n别的正文\n@storage_get("x",n)'))
 expect(new Set(sites('@storage_set("x",1)\n@storage_get("x",n)')).size).toBe(2)
})
it('distinguishes branch paths and get target changes',()=>{
 const program=(body:string)=>{const r=analyze([parse('~ let n=0\n~ let m=0\n'+body+'\n-> END','main.kin')]);if(!r.program)throw new Error('fixture');return r.program}
 const p=program('@if {true}\n> @storage_get("x",n)\n@else\n> @storage_get("x",n)')
 const conditional=p.files[0]!.preamble.find(e=>e.kind==='conditional')!
 if(conditional.kind!=='conditional')throw new Error('fixture')
 const map=buildStorageSiteMap(p)
 expect(map.get(conditional.branches[0]!.body[0] as Command)).not.toBe(map.get(conditional.branches[1]!.body[0] as Command))
 const a=program('@storage_get("x",n)'),b=program('@storage_get("x",m)')
 expect(buildStorageSiteMap(a).get(a.files[0]!.preamble[2] as Command)).not.toBe(buildStorageSiteMap(b).get(b.files[0]!.preamble[2] as Command))
})
