import { it, expect } from 'vitest'
import { parseStorageTrace } from './trace'
it('validates versioned storage traces without filtering corrupt operations',()=>{
 const trace={version:1,entries:[{site:'g',op:'get',key:'',outcome:{ok:true,read:{found:true,value:[1]}}}]}
 const parsed=parseStorageTrace(trace)
 expect(parsed).toEqual(trace)
 ;(trace.entries[0]!.outcome.read.value).push(2)
 expect(parsed.entries[0]).toMatchObject({outcome:{read:{value:[1]}}})
 for(const raw of [undefined,{version:2,entries:[]},{version:1,entries:[{}]},{version:1,entries:[{site:'x',op:'get',key:'x',outcome:{ok:true}}]}, {version:1,entries:[{site:'x',op:'remove',key:'x',outcome:{ok:false,fault:{code:'unknown',message:'bad'}}}]}])expect(()=>parseStorageTrace(raw)).toThrow()
})
