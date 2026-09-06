import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { createMemoryGateway } from './files/memoryGateway'
import { resetAppTestEnvironment, cmView, editorValue, typeInEditor, MAIN, END, fileMenu } from './test/appTestHelpers'

beforeEach(resetAppTestEnvironment)

describe('App 作品前端资源（T077）', () => {
  function gwTheme(css = '.player{--kiny-page-bg:#fff}') {
    return createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/末.kin': END,
        '/proj/theme.css': css,
        '/proj/assets/bg.png': 'PNGBYTES',
      },
    })
  }
  const styleTexts = () => Array.from(document.querySelectorAll('style[data-kiny-project-styles]')).map((s) => s.textContent ?? '')
  /** `.css` 打开的是双模编辑器，默认停在「外观」；要文本编辑器就切「原文」。 */
  const openRawTab = async () => userEvent.click(await screen.findByRole('tab', { name: '原文' }))

  it('只有 theme.css 带「外观」页：别的 .css 是纯文本编辑器', async () => {
    // 零目录约定下全部 .css 按字典序叠加。在第二个样式文件里开外观页，它会把 player 默认值
    // 当成「这个作品现在的样子」显示（其实生效的是 theme.css 的值），随手一拖就把 token 写进
    // 这个文件、按字典序盖死 theme.css——而单文件扫描看不见这件事，连提示都不会有。
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/theme.css': '.player{--kiny-page-bg:#fff}',
        '/proj/zz-panel.css': '.player .panel-bottom{background:#000}',
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await userEvent.click((await screen.findAllByText('zz-panel.css'))[0])
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('panel-bottom'))
    expect(screen.queryByRole('tab', { name: '外观' })).not.toBeInTheDocument()

    await userEvent.click((await screen.findAllByText('theme.css'))[0])
    expect(await screen.findByRole('tab', { name: '外观' })).toBeInTheDocument()
  })

  it('theme.css 的判定不分大小写', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/Theme.CSS': '.player{--kiny-text:#fff}',
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await userEvent.click((await screen.findAllByText('Theme.CSS'))[0])
    expect(await screen.findByRole('tab', { name: '外观' })).toBeInTheDocument()
  })

  it('打开项目 → 预览注入作品主题 css；点资源管理器里的 .css 得双模编辑器，原文页可编辑', async () => {
    render(<App gateway={gwTheme()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    expect(styleTexts().join('')).toContain('--kiny-page-bg:#fff')

    await userEvent.click((await screen.findAllByText('theme.css'))[0])
    expect(await screen.findByRole('tab', { name: '外观' })).toHaveAttribute('aria-selected', 'true')
    await openRawTab()
    await waitFor(() => expect(cmView().state.doc.toString()).toBe('.player{--kiny-page-bg:#fff}'))
  })

  it('注入预览的作品 css 被限定到预览容器：越界选择器影响不到编辑器界面（T094）', async () => {
    render(<App gateway={gwTheme('body{background:red}\n.player p{color:blue}')} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const css = styleTexts().join('')
    // 作者的 `body{}` 映射成了预览容器自身，`.player p` 加了容器前缀——两条都出不了预览区。
    expect(css).toContain(':where(.preview-stage){background:red}')
    expect(css).toContain(':where(.preview-stage) .player p{color:blue}')
    // 未限定的裸 body 规则一条都不能留在文档里。
    expect(css).not.toMatch(/(^|[};])\s*body\s*\{/)
  })

  it('外观页调 token → 定点写回、预览即时换肤（无需保存）', async () => {
    render(<App gateway={gwTheme()} />)
    await fileMenu('打开项目...')
    await userEvent.click((await screen.findAllByText('theme.css'))[0])
    fireEvent.change(await screen.findByLabelText('页面底色'), { target: { value: '#123456' } })
    await waitFor(() => expect(styleTexts().join('')).toContain('#123456'))
  })

  it('编辑 css 原文 → 预览即时重注入（无需保存）', async () => {
    render(<App gateway={gwTheme()} />)
    await fileMenu('打开项目...')
    await userEvent.click((await screen.findAllByText('theme.css'))[0])
    await openRawTab()
    await typeInEditor('/*x*/')
    await waitFor(() => expect(styleTexts().join('')).toContain('/*x*/'))
  })

  it('校验只吃 .kin：css 内容不产出 Kin 诊断', async () => {
    render(<App gateway={gwTheme('这不是 Kin 语法 @@@ {')} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await screen.findByRole('button', { name: '向左' }) // 正向证明防抖校验已产出可播放 program
    expect(screen.queryByText(/theme\.css/)).not.toBeNull() // 文件在资源管理器里
    expect(document.querySelector('.diag-row')).toBeNull() // 但没有诊断
  })

  it('导入 .css 资源 → 立刻可编辑且即刻计入预览主题（不必重开项目）', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        // 导入源：memoryGateway 的 importAsset 会把内容写成 <binary:…> 占位，
        // 故这里断言「文本资源被回读进缓冲」而非具体内容。
      },
      importPicks: ['/ext/theme.css'],
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    fireEvent.contextMenu(within(explorer).getByText('main.kin')) // 右键根级文件 → 导入到项目根
    fireEvent.click(screen.getByText('导入资源…'))
    // 导入后进了缓冲：新 tab 打开且编辑区拿到文本（不是「未打开文件」的空态）。
    // `.css` 开的是双模编辑器，文本在「原文」页。
    await openRawTab()
    await waitFor(() => expect(cmView().state.doc.toString()).toContain('binary'))
  })

  it('「文件 → 作品主题…」：项目里没有 .css 时按模板新建 theme.css 并打开', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await fileMenu('作品主题...')
    // 新建的 theme.css 已打开为双模编辑器，且模板里的 token 已回填进控件
    expect(await screen.findByLabelText('页面底色')).toHaveValue('#0d1117')
    expect((await screen.findAllByText('theme.css')).length).toBeGreaterThan(0)
  })

  it('「文件 → 作品主题…」：已有 theme.css 时打开它，不重复新建', async () => {
    const g = gwTheme()
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await fileMenu('作品主题...')
    expect(await screen.findByRole('tab', { name: '外观' })).toBeInTheDocument()
    // 打开的是原有那个文件（内容还在），没有被新建覆盖
    expect(await g.readTextFile('/proj', 'theme.css')).toBe('.player{--kiny-page-bg:#fff}')
  })

  it('「文件 → 作品角色…」：项目里没有角色表时按模板新建 characters.json 并打开', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await fileMenu('作品角色...')
    // 新建的 characters.json 已打开为角色编辑器，模板里的两个示例角色进了 GUI
    expect(await screen.findByRole('tab', { name: '角色' })).toBeInTheDocument()
    const names = screen.getAllByRole('textbox', { name: '角色名' }).map((el) => (el as HTMLInputElement).value)
    expect(names).toEqual(['克里斯托弗', '阿黎娅'])
    expect((await screen.findAllByText('characters.json')).length).toBeGreaterThan(0)
  })

  it('「文件 → 作品角色…」：已有 characters.json 时打开它，不重复新建', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/characters.json': '{"林然":{}}',
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await fileMenu('作品角色...')
    expect(await screen.findByRole('tab', { name: '角色' })).toBeInTheDocument()
    // 打开的是原有那个文件（内容还在），没有被模板覆盖
    expect(await g.readTextFile('/proj', 'characters.json')).toBe('{"林然":{}}')
    expect(screen.getAllByRole('textbox', { name: '角色名' }).map((el) => (el as HTMLInputElement).value)).toEqual(['林然'])
  })

  it('资源问题（非法族名）→ 预览栏出现提示角标', async () => {
    const g = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/字体(粗).woff2': 'FONT',
      },
    })
    render(<App gateway={g} />)
    await fileMenu('打开项目...')
    expect(await screen.findByText(/资源 1 项问题/)).toBeInTheDocument()
  })

  it('设置里关掉「预览应用作品主题」→ 不再注入', async () => {
    localStorage.clear()
    render(<App gateway={gwTheme()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await userEvent.click(screen.getByRole('menuitem', { name: '视图' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: '设置...' }))
    await userEvent.click(await screen.findByRole('tab', { name: '编辑器' }))
    await userEvent.click(await screen.findByRole('switch', { name: '预览应用作品主题' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(styleTexts().join('')).not.toContain('--kiny-page-bg:#fff'))
  })
})

describe('App 导入资源（T027）', () => {
  beforeEach(() => { localStorage.clear() })

  function gwImport(over: { importPicks?: string[] | null; extraFiles?: Record<string, string> } = {}) {
    const sink: { dir: string; destRel: string; sourceAbsPath: string }[] = []
    const gateway = createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN, '/proj/末.kin': END, ...over.extraFiles,
      },
      importPicks: over.importPicks ?? null,
      importSink: sink,
    })
    return { gateway, sink }
  }
  const explorer = () => screen.getByRole('navigation', { name: '资源管理器' })
  const importVia = (rowText: string) => {
    fireEvent.contextMenu(within(explorer()).getByText(rowText))
    fireEvent.click(screen.getByText('导入资源…'))
  }

  it('右键根级文件 → 导入 → importAsset(项目根, 文件名, 源路径) + 新 entry 出现在树', async () => {
    const { gateway, sink } = gwImport({ importPicks: ['/ext/pic.png'] })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin') // main.kin 在根 → 目标 ''
    await waitFor(() => expect(sink).toEqual([{ dir: '/proj', destRel: 'pic.png', sourceAbsPath: '/ext/pic.png' }]))
    expect(await within(explorer()).findByText('pic.png')).toBeInTheDocument()
  })

  it('取消选择（pickImportFiles 返回 null）→ 不导入', async () => {
    const { gateway, sink } = gwImport({ importPicks: null })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin')
    await Promise.resolve()
    expect(sink).toEqual([])
  })

  it('同名冲突 → 覆盖 → importAsset 同路径', async () => {
    const { gateway, sink } = gwImport({ importPicks: ['/ext/pic.png'], extraFiles: { '/proj/pic.png': 'X' } })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin')
    await userEvent.click(await screen.findByRole('button', { name: '覆盖' }))
    await waitFor(() => expect(sink).toEqual([{ dir: '/proj', destRel: 'pic.png', sourceAbsPath: '/ext/pic.png' }]))
  })

  it('同名冲突 → 改名 → importAsset 唯一路径 pic-1.png', async () => {
    const { gateway, sink } = gwImport({ importPicks: ['/ext/pic.png'], extraFiles: { '/proj/pic.png': 'X' } })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin')
    await userEvent.click(await screen.findByRole('button', { name: '改名' }))
    await waitFor(() => expect(sink).toEqual([{ dir: '/proj', destRel: 'pic-1.png', sourceAbsPath: '/ext/pic.png' }]))
  })

  it('同名冲突 → 跳过 → 不调 importAsset', async () => {
    const { gateway, sink } = gwImport({ importPicks: ['/ext/pic.png'], extraFiles: { '/proj/pic.png': 'X' } })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin')
    await userEvent.click(await screen.findByRole('button', { name: '跳过' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '资源同名冲突' })).toBeNull())
    expect(sink).toEqual([])
  })

  it('多文件多冲突 → 勾「应用到其余」+ 改名 → 只弹一次、其余同样改名', async () => {
    const { gateway, sink } = gwImport({
      importPicks: ['/ext/a.png', '/ext/b.png'],
      extraFiles: { '/proj/a.png': 'X', '/proj/b.png': 'Y' },
    })
    render(<App gateway={gateway} />)
    await fileMenu('打开项目...')
    importVia('main.kin')
    // 第一个冲突弹框：勾选应用到其余，选改名
    await userEvent.click(await screen.findByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: '改名' }))
    // 第二个冲突不再弹框，自动改名
    await waitFor(() => expect(sink).toEqual([
      { dir: '/proj', destRel: 'a-1.png', sourceAbsPath: '/ext/a.png' },
      { dir: '/proj', destRel: 'b-1.png', sourceAbsPath: '/ext/b.png' },
    ]))
    expect(screen.queryByRole('dialog', { name: '资源同名冲突' })).toBeNull()
  })
})

describe('App 媒体预览（T093）', () => {
  function gwMedia() {
    return createMemoryGateway({
      pickedDir: '/proj',
      files: {
        '/proj/kiny.json': JSON.stringify({ name: '雾港', version: '1.0.0', engine: '0.1.0', entry: 'main.kin' }),
        '/proj/main.kin': MAIN,
        '/proj/图/立绘.png': 'PNGBYTES',
        '/proj/音/雨.mp3': 'MP3BYTES',
        '/proj/字/楷体.woff2': 'FONTBYTES',
      },
    })
  }
  /** 展开资源管理器里的某文件夹（默认折叠），返回资源管理器容器。 */
  async function expandDir(name: string) {
    const explorer = await screen.findByRole('navigation', { name: '资源管理器' })
    await userEvent.click(within(explorer).getByText(name))
    return explorer
  }

  it('点图片 → 编辑区出媒体查看器（img 指向资源 URL），右侧故事预览仍在', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const explorer = await expandDir('图')
    await userEvent.click(within(explorer).getByText('立绘.png'))

    const view = await screen.findByTestId('media-view')
    const img = within(view).getByRole('img') as HTMLImageElement
    // ?v=计数：外部同步刷新用；本用例未触发同步，恒为初值 0。
    expect(img.getAttribute('src')).toBe('mem://图/立绘.png?v=0')
    expect(within(view).getByTestId('media-status').textContent).toContain('图/立绘.png')
    // 媒体 tab 与 .kin tab 并存，且右侧预览未被顶掉
    expect(screen.getByRole('tablist').textContent).toContain('图/立绘.png')
    expect(screen.getByTestId('preview')).toBeInTheDocument()
    // 文本编辑器让位给查看器（不是两者并存）
    expect(document.querySelector('.cm-editor')).toBeNull()
  })

  it('点音频 → 原生 audio 试听', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const explorer = await expandDir('音')
    await userEvent.click(within(explorer).getByText('雨.mp3'))
    const audio = await screen.findByTestId('media-audio')
    expect(audio.getAttribute('src')).toBe('mem://音/雨.mp3?v=0')
  })

  it('点字体 → 不开 tab（没有查看器）', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const explorer = await expandDir('字')
    await userEvent.click(within(explorer).getByText('楷体.woff2'))
    expect(screen.queryByTestId('media-view')).toBeNull()
    expect(screen.getByRole('tablist').textContent).not.toContain('楷体.woff2')
  })

  it('媒体 tab 与 .kin tab 之间来回切换：文本编辑器与查看器各自回位', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const explorer = await expandDir('图')
    await userEvent.click(within(explorer).getByText('立绘.png'))
    await screen.findByTestId('media-view')

    const tabs = screen.getByRole('tablist')
    await userEvent.click(within(tabs).getByText('main.kin'))
    await waitFor(() => expect(editorValue()).toContain('开场。'))
    expect(screen.queryByTestId('media-view')).toBeNull()

    await userEvent.click(within(tabs).getByText('图/立绘.png'))
    expect(await screen.findByTestId('media-view')).toBeInTheDocument()
  })

  it('媒体 tab 永不脏：编辑过入口后关媒体 tab 不弹守卫，入口脏点不受影响', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    await typeInEditor('x') // 弄脏入口（媒体不该被卷入）
    const explorer = await expandDir('图')
    await userEvent.click(within(explorer).getByText('立绘.png'))
    await screen.findByTestId('media-view')

    await userEvent.click(screen.getByRole('button', { name: '关闭 图/立绘.png' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(screen.queryByTestId('media-view')).toBeNull())
    // 入口的脏点仍在（媒体 tab 的开关与保存状态无关）
    expect(document.querySelector('.tab-dirty')).not.toBeNull()
  })

  it('会话恢复：上次停在图片 tab → 重开项目仍回到该图片', async () => {
    render(<App gateway={gwMedia()} />)
    await fileMenu('打开项目...')
    await screen.findAllByText('main.kin')
    const explorer = await expandDir('图')
    await userEvent.click(within(explorer).getByText('立绘.png'))
    await screen.findByTestId('media-view')
    await fileMenu('关闭项目')
    await waitFor(() => expect(document.querySelector('.launch')).not.toBeNull())

    await fileMenu('打开项目...')
    expect(await screen.findByTestId('media-view')).toBeInTheDocument()
    expect((screen.getByRole('img') as HTMLImageElement).getAttribute('src')).toBe('mem://图/立绘.png?v=0')
  })
})
