import {beforeEach,it,expect,vi} from 'vitest'
import {StrictMode} from 'react'
import {render,screen,within,waitFor,act,fireEvent} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {App} from './App'
import {createMemoryGateway} from './files/memoryGateway'
import {resetAppTestEnvironment,fileMenu,cmView} from './test/appTestHelpers'
import {storageKey,resolveStorageScope} from '@kiny/player'
const source='~ let n=0\n@text_speed(0)\n@text_fade(0)\n@storage_get("count",n)\n~ n+=1\n@storage_set("count",n)\ncount {n}\n* [finish] -> A\n=== A ===\n@storage_get("count",n)\n~ n+=1\n@storage_set("count",n)\n-> END'
const key=storageKey(resolveStorageScope('preview','storage-demo-a',{kind:'project',value:'/proj'}),'count')
beforeEach(resetAppTestEnvironment)
it('opens once under StrictMode, edits ten times without writes, then uses live forward/restart',async()=>{
 const gateway=createMemoryGateway({pickedDir:'/proj',files:{'/proj/project.kiw':JSON.stringify({id:'storage-demo-a',name:'demo',engine:'0.1.0',version:'1',entry:'main.kin'}),'/proj/main.kin':source}})
 const set=vi.spyOn(Storage.prototype,'setItem')
 render(<StrictMode><App gateway={gateway}/></StrictMode>);await fileMenu('打开项目...')
 const preview=await screen.findByTestId('preview');await within(preview).findByText('count 1')
 for(let i=0;i<10;i++) {
  const src=source.replace('count {n}',`edit${i} {n}`)
  await act(async()=>{const view=cmView();view.dispatch({changes:{from:0,to:view.state.doc.length,insert:src}})})
  await waitFor(()=>expect(within(preview).getByText(`edit${i} 1`)).toBeInTheDocument())
 }
 expect(set.mock.calls.filter(c=>c[0]===key)).toHaveLength(1)
 await userEvent.click(within(preview).getByRole('button',{name:'finish'}))
 await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:2}))
 await userEvent.click(within(preview).getByRole('button',{name:'← 上一步'}))
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:2})
 await userEvent.click(within(preview).getByRole('button',{name:'↺ 重开预览'}))
 await waitFor(()=>expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:3}))
 set.mockRestore()
},15000)
it('closing a project cancels a pending preview write and revokes its old run',async()=>{
 const src='~ let n=0\n@storage_get("count",n)\n~ n+=1\n@sleep(700)\n@storage_set("count",n)\nready\n-> END'
 const gateway=createMemoryGateway({pickedDir:'/proj',files:{'/proj/project.kiw':JSON.stringify({id:'storage-demo-a',name:'demo',engine:'0.1.0',version:'1',entry:'main.kin'}),'/proj/main.kin':src}})
 render(<App gateway={gateway}/>);await fileMenu('打开项目...')
 const preview=await screen.findByTestId('preview');await within(preview).findByText('ready')
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:1})
 await userEvent.click(within(preview).getByRole('button',{name:'↺ 重开预览'}))
 await fileMenu('关闭项目');await waitFor(()=>expect(screen.queryByTestId('preview')).toBeNull())
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,850))})
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:1})
})

it('editing during sleep cancels the deleted write before debounced validation',async()=>{
 const src='~ let n=0\n@storage_get("count",n)\n~ n+=1\n@sleep(200)\n@storage_set("count",n)\nready\n-> END'
 const gateway=createMemoryGateway({pickedDir:'/proj',files:{'/proj/project.kiw':JSON.stringify({id:'storage-demo-a',name:'demo',engine:'0.1.0',version:'1',entry:'main.kin'}),'/proj/main.kin':src}})
 render(<App gateway={gateway}/>);await fileMenu('打开项目...')
 const preview=await screen.findByTestId('preview');await within(preview).findByText('ready')
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:1})
 await userEvent.click(within(preview).getByRole('button',{name:'↺ 重开预览'}))
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));const view=cmView();view.dispatch({changes:{from:0,to:view.state.doc.length,insert:src.replace('@storage_set("count",n)','')}})})
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,650))})
 await within(preview).findByText('ready')
 expect(JSON.parse(localStorage.getItem(key)!)).toEqual({version:1,value:1})
})

it('ordinary preview sleep keeps its original cancellation timing during edits',async()=>{
 const src='@text_speed(0)\n@text_fade(0)\n@sleep(200)\nold ready\n-> END'
 const gateway=createMemoryGateway({pickedDir:'/proj',files:{'/proj/project.kiw':JSON.stringify({name:'demo',engine:'0.1.0',version:'1',entry:'main.kin'}),'/proj/main.kin':src}})
 render(<App gateway={gateway}/>);await fileMenu('打开项目...')
 const preview=await screen.findByTestId('preview');await within(preview).findByText('old ready')
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout']})
 try {
  fireEvent.click(within(preview).getByRole('button',{name:'↺ 重开预览'}))
  await act(async()=>{vi.advanceTimersByTime(30);const view=cmView();view.dispatch({changes:{from:0,to:view.state.doc.length,insert:src.replace('old ready','new ready')}})})
  await act(async()=>{vi.advanceTimersByTime(210)})
  expect(within(preview).getByText('old ready')).toBeInTheDocument()
  await act(async()=>{vi.advanceTimersByTime(120)})
  expect(within(preview).getByText('new ready')).toBeInTheDocument()
 } finally {vi.useRealTimers()}
})
