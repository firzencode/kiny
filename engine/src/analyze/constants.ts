/** §12.1 内置函数名：保留标识符。 */
export const BUILTINS = new Set([
  'random', 'seed_random', 'turns', 'turns_since',
  'seq', 'cycle', 'once', 'shuffle',
])

/** 引擎保留名（非函数的内置成员）：可引用，但声明 / 赋值均报 error。 */
export const RESERVED_NAMES = new Set(['$nodes'])

export interface KinCommandDescriptor {
  readonly name: string
  readonly description: string
  readonly signature: string
  readonly template: string
  /** 模板内首个建议编辑区间；无参命令为 null，插入后光标落在模板末尾。 */
  readonly firstEdit: Readonly<{ from: number; to: number }> | null
  /** 从 1 开始的默认常用顺序；未声明即不进入默认常用列表。 */
  readonly defaultFavoriteRank?: number
}

type CommandInit = Omit<KinCommandDescriptor, 'firstEdit'> & { readonly firstEditText?: string }

function command(init: CommandInit): KinCommandDescriptor {
  const { firstEditText, ...rest } = init
  if (firstEditText === undefined) return { ...rest, firstEdit: null }
  const from = init.template.indexOf(firstEditText)
  if (from < 0) throw new Error(`命令 @${init.name} 的首编辑文本不在模板中`)
  return { ...rest, firstEdit: { from, to: from + firstEditText.length } }
}

/**
 * §11.1 内置命令目录。声明顺序同时是命令面板与 `@` 补全的稳定顺序。
 * 校验白名单和 editor 的发现/插入 UI 都从这里投影，不再维护平行清单。
 */
export const COMMAND_CATALOG: readonly KinCommandDescriptor[] = [
  command({ name: 'bg_show', description: '显示背景图，可为当前图片取消主题模糊', signature: '@bg_show(image [, treatment])', template: '@bg_show("assets/background.jpg")', firstEditText: 'assets/background.jpg', defaultFavoriteRank: 1 }),
  command({ name: 'bg_hide', description: '隐藏当前背景图', signature: '@bg_hide()', template: '@bg_hide()' }),
  command({ name: 'bgm_play', description: '播放或切换循环背景音乐，可选 0–1 音量', signature: '@bgm_play(audio [, volume])', template: '@bgm_play("assets/music.mp3")', firstEditText: 'assets/music.mp3', defaultFavoriteRank: 2 }),
  command({ name: 'bgm_pause', description: '暂停背景音乐', signature: '@bgm_pause()', template: '@bgm_pause()' }),
  command({ name: 'bgm_stop', description: '停止背景音乐', signature: '@bgm_stop()', template: '@bgm_stop()' }),
  command({ name: 'sfx', description: '播放一次性音效', signature: '@sfx(audio)', template: '@sfx("assets/sound.mp3")', firstEditText: 'assets/sound.mp3', defaultFavoriteRank: 3 }),
  command({ name: 'img', description: '在正文流中插入图片', signature: '@img(path [, alt] [, class])', template: '@img("assets/image.jpg", "图片说明")', firstEditText: 'assets/image.jpg', defaultFavoriteRank: 4 }),
  command({ name: 'divider', description: '在正文流中插入分割线', signature: '@divider([class])', template: '@divider()' }),
  command({ name: 'clear', description: '清除已显示的正文，保留背景和音乐', signature: '@clear()', template: '@clear()', defaultFavoriteRank: 5 }),
  command({ name: 'step_mode', description: '切换逐段或连续推进模式', signature: '@step_mode(mode)', template: '@step_mode("line")', firstEditText: 'line' }),
  command({ name: 'text_speed', description: '设置打字机每秒显示字数，0 表示瞬显', signature: '@text_speed(cps)', template: '@text_speed(80)', firstEditText: '80' }),
  command({ name: 'text_fade', description: '设置每字淡入毫秒数，0 表示无淡入', signature: '@text_fade(ms)', template: '@text_fade(300)', firstEditText: '300' }),
  command({ name: 'scroll_mode', description: '切换自动或手动阅读视角滚动', signature: '@scroll_mode(mode)', template: '@scroll_mode("auto")', firstEditText: 'auto' }),
  command({ name: 'sleep', description: '插入不可跳过的定时停顿', signature: '@sleep(ms)', template: '@sleep(1000)', firstEditText: '1000', defaultFavoriteRank: 6 }),
  command({ name: 'panel', description: '登记、更新或清空固定区域模板', signature: '@panel(slot, template)', template: '@panel("left", "状态")', firstEditText: 'left' }),
  command({ name: 'input', description: '暂停故事并把读者输入写回已声明变量', signature: '@input(var [, hint])', template: '@input(player_name, "请输入文字")', firstEditText: 'player_name' }),
  command({ name: 'storage_get', description: '读取跨周目记录到变量，缺键保留原值', signature: '@storage_get(key, target)', template: '@storage_get("clear_count", clear_count)', firstEditText: 'clear_count' }),
  command({ name: 'storage_set', description: '保存跨周目 JSON 数据', signature: '@storage_set(key, value)', template: '@storage_set("clear_count", clear_count)', firstEditText: 'clear_count' }),
  command({ name: 'storage_remove', description: '删除指定跨周目记录', signature: '@storage_remove(key)', template: '@storage_remove("clear_count")', firstEditText: 'clear_count' }),
]

/** §11.1 内置命令名；兼容导出，严格从结构化目录派生。 */
export const COMMAND_NAMES: ReadonlySet<string> = new Set(COMMAND_CATALOG.map((entry) => entry.name))

/**
 * §6 JS 内建全局白名单（保守，按需扩充）。
 * 容器类：`Map`/`Set`/`Date` 经快照白名单编解码存读档保真（T076）；`WeakMap`/`WeakSet` 可用但
 * 内容不可枚举、存档会丢，由 analyze `non-json-global` warning 提示（见 checks/non-json-globals.ts）。
 */
export const JS_GLOBALS = new Set([
  'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Date',
  'Map', 'Set', 'WeakMap', 'WeakSet',
  'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'undefined', 'NaN', 'Infinity',
])

/** §7 ASCII 标识符规则（变量名 / 标签 / 参数名）。 */
export const ASCII_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/
