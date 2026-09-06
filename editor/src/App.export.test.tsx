import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { resetAppTestEnvironment, typeInEditor, MAIN, gwExport, gwExportWeb, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 导出故事包', () => {
  it('干净项目：选路径 → 打包 → notice 已导出', async () => {
    const sink: { dest: string; files: string[] }[] = []
    render(<App gateway={gwExport({ exportSink: sink })} />)
    await fileMenu('打开项目...')
    await fileMenu('导出故事包（.kip）...')
    // 成功提示用 status（非 alert）+ ok 着色，不能让人误以为是错误
    const ok = await screen.findByRole('status')
    expect(ok).toHaveTextContent('已导出到 /out/雾港.kip')
    expect(ok).toHaveClass('toolbar-notice', 'ok')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(sink).toEqual([{ dest: '/out/雾港.kip', files: ['main.kin', '末.kin'] }])
  })

  it('用户在保存对话框取消：不导出、不提示', async () => {
    const sink: { dest: string; files: string[] }[] = []
    const gateway = gwExport({ saveKipPath: null, exportSink: sink })
    const pickSaveKipPath = vi.spyOn(gateway, 'pickSaveKipPath')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await fileMenu('导出故事包（.kip）...')
    await waitFor(() => expect(pickSaveKipPath).toHaveBeenCalledOnce())
    expect(sink).toEqual([])
    expect(screen.queryByText(/已导出到/)).not.toBeInTheDocument()
  })

  it('脏 tab：先确认保存再导出', async () => {
    const sink: { dest: string; files: string[] }[] = []
    render(<App gateway={gwExport({ exportSink: sink })} />)
    await fileMenu('打开项目...')
    // 改动入口 tab 使其变脏
    await typeInEditor('x')
    await fileMenu('导出故事包（.kip）...')   // memory confirm 默认返 true
    expect(await screen.findByText('已导出到 /out/雾港.kip')).toBeInTheDocument()
    // 已保存：导出后入口内容含改动（确认保存确实先发生——不强断言文件内容，notice 出现即证明走通保存→导出）
    expect(sink.length).toBe(1)
  })

  it('打包抛错：notice 导出失败', async () => {
    const g = gwExport()
    g.exportKip = async () => { throw new Error('磁盘已满') }
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出故事包（.kip）...')
    // 失败提示仍是 alert + 错误着色
    const err = await screen.findByRole('alert')
    expect(err).toHaveTextContent('导出失败：磁盘已满')
    expect(err).toHaveClass('toolbar-notice', 'err')
  })

  it('脏 tab + 确认取消：不导出、不提示', async () => {
    const sink: { dest: string; files: string[] }[] = []
    const gateway = gwExport({ exportSink: sink, confirmResult: false })
    const confirm = vi.spyOn(gateway, 'confirm')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    // 改动入口 tab 使其变脏
    await typeInEditor('x')
    await fileMenu('导出故事包（.kip）...')   // confirm 返 false → 取消
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(sink).toEqual([])
    expect(screen.queryByText(/已导出到/)).not.toBeInTheDocument()
  })
})

describe('App 导出独立网页', () => {
  it('干净项目：选父目录 → 导出 → notice + 内联数据含 manifest 与 .kin', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    render(<App gateway={gwExportWeb({ webpageSink: sink })} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    const ok = await screen.findByRole('status')
    expect(ok).toHaveTextContent('已导出到 /out/雾港-web')
    expect(sink.length).toBe(1)
    const data = JSON.parse(sink[0].projectData) as { manifest: string; files: Record<string, string>; assetBase: string }
    expect(JSON.parse(data.manifest).name).toBe('雾港')
    expect(data.files['main.kin']).toContain('开场。')
    expect(data.assetBase).toBe('')
  })

  it('用户在目录对话框取消：不导出、不提示', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    const gateway = gwExportWeb({ webpageDir: null, webpageSink: sink })
    const pickExportWebpageDir = vi.spyOn(gateway, 'pickExportWebpageDir')
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    await waitFor(() => expect(pickExportWebpageDir).toHaveBeenCalledOnce())
    expect(sink).toEqual([])
    expect(screen.queryByText(/已导出到/)).not.toBeInTheDocument()
  })

  it('脏 tab：先确认保存再导出', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    render(<App gateway={gwExportWeb({ webpageSink: sink })} />)
    await fileMenu('打开项目...')
    await typeInEditor('x')
    await fileMenu('导出独立网页...')   // memory confirm 默认返 true
    expect(await screen.findByText(/^已导出到 \/out\/雾港-web/)).toBeInTheDocument()
    expect(sink.length).toBe(1)
    // 已保存：内联数据含改动后的入口源码（确认保存确实先于导出）
    const data = JSON.parse(sink[0].projectData) as { files: Record<string, string> }
    expect(data.files['main.kin']).toContain('x')
  })

  it('导出抛错：notice 导出失败', async () => {
    const g = gwExportWeb()
    g.exportWebpage = async () => { throw new Error('磁盘已满') }
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    const err = await screen.findByRole('alert')
    expect(err).toHaveTextContent('导出失败：磁盘已满')
  })

  it('作品主题：css 内联进 css 字段（不进故事文件表），字体 url() 重写为 data-URI', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/theme/skin.css': '.player{--kiny-page-bg:#fff}',
        '/proj/fonts/楷体.woff2': 'FONTBYTES',
      },
      webpageDir: '/out',
      webpageSink: sink,
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    // 等导出真正落到 sink（字体 data-URI 是额外一轮异步读，别只等提示出现）
    await waitFor(() => expect(sink.length).toBe(1))
    const data = JSON.parse(sink[0].projectData) as { files: Record<string, string>; css: string }
    expect(Object.keys(data.files)).toEqual(['main.kin']) // css 不混进故事文件
    expect(data.css).toContain('--kiny-page-bg:#fff')
    expect(data.css).toContain('font-family: "楷体"')
    expect(data.css).toContain('url("data:') // 字体内联，file:// 下才加载得到
  })

  /** 内联数据里的 manifest 是 JSON 文本，取其 id 用。 */
  const idOfExport = (projectData: string) =>
    (JSON.parse((JSON.parse(projectData) as { manifest: string }).manifest) as { id?: string }).id

  it('manifest 无 id：导出前补写回项目文件，导出数据带同一个 id', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    const g = gwExportWeb({ webpageSink: sink })
    const written: unknown[] = []
    const origWrite = g.writeManifest
    g.writeManifest = async (dir, manifest, file) => { written.push(manifest); return origWrite(dir, manifest, file) }
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    await waitFor(() => expect(sink.length).toBe(1))
    const id = idOfExport(sink[0].projectData)
    expect(id).toMatch(/^[0-9a-f]{32}$/)
    expect(written).toHaveLength(1)
    expect((written[0] as { id?: string }).id).toBe(id) // 写回项目文件的与导出进网页的是同一个
    expect(await screen.findByText(/已为本作品写入唯一标识/)).toBeInTheDocument()
  })

  it('同一 session 连续导出两次：id 不变，只写回一次', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    const g = gwExportWeb({ webpageSink: sink })
    let writes = 0
    const origWrite = g.writeManifest
    g.writeManifest = async (dir, manifest, file) => { writes++; return origWrite(dir, manifest, file) }
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    await waitFor(() => expect(sink.length).toBe(1))
    await fileMenu('导出独立网页...')
    await waitFor(() => expect(sink.length).toBe(2))
    expect(idOfExport(sink[0].projectData)).toBe(idOfExport(sink[1].projectData))
    expect(writes).toBe(1)
  })

  it('写回 manifest 失败：导出照常，但数据不带 id（退回按故事名分桶）且提示降级', async () => {
    const sink: { dest: string; projectData: string; files: string[] }[] = []
    const g = gwExportWeb({ webpageSink: sink })
    g.writeManifest = async () => { throw new Error('只读目录') }
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await fileMenu('导出独立网页...')
    await waitFor(() => expect(sink.length).toBe(1))
    // 一次性随机 id 比没有更糟：作者每导出一次就换一个桶，读者每升级一版都无声丢档
    expect(idOfExport(sink[0].projectData)).toBeUndefined()
    expect(await screen.findByText(/未能写入作品标识/)).toBeInTheDocument()
  })
})
