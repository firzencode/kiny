/** 角色表的约定名文件（项目根相对；与 `theme.css` 同一性质）。 */
export const CHARACTERS_FILE = 'characters.json'

/** 一个角色的生效呈现设定。 */
export interface CharacterInfo {
  /**
   * 生效颜色（CSS 颜色串）。**缺席 = 这个角色不着色**——旧 WebView 不支持相对颜色语法、
   * 作者又没写死颜色时会这样；台词退回正文色，仍完整可读，只是失去区分。
   * 注意这样的角色**仍在表里**：标记的隐藏与简称归一与颜色无关，不能因为没颜色就不认它。
   */
  readonly color?: string
  /** 简称：与全名完全等价地参与标注匹配，显示时归一到全名。缺席 = 没声明。 */
  readonly abbr?: string
}

/**
 * 作品的角色设定（`characters.json` 的解析结果）。
 *
 * `byName` **保序**：键顺序即声明顺序，也就是自动配色的槽位顺序——增删角色时保序，
 * 否则已有角色的颜色会跳。
 */
export interface CharacterTable {
  /** 全名 → 设定。保序。 */
  readonly byName: ReadonlyMap<string, CharacterInfo>
  /** 简称 → 全名。冲突已在此解掉：撞上任何全名的简称不入表（全名优先），两人撞同一简称时先声明者胜。 */
  readonly byAbbr: ReadonlyMap<string, string>
  /** 台词行首的说话人标记是否呈现给读者（作品级 `options.showNames`），默认真。 */
  readonly showNames: boolean
}

/** 没有角色设定时的表。模块级常量：每次新建对象会让下游的引用比较失效。 */
export const EMPTY_CHARACTERS: CharacterTable = { byName: new Map(), byAbbr: new Map(), showNames: true }

/** 八个色相槽，色相环均分。角色按声明顺序取槽，第九个起循环复用。 */
export const SLOT_HUES = [0, 45, 90, 135, 180, 225, 270, 315]

/**
 * 第 n 个槽位的自动色：**明度借当前主题的正文色、色相取固定槽位**。
 *
 * - `l` 取自 `--kiny-text` —— 明度与正文文字同级，而正文的可读性已由主题保证。四套内置主题
 *   以及作者自己在 `theme.css` 里拖出来的任意底色，角色色都自动跟着走。
 * - 色相是**字面量**、不从正文色继承 —— 内置主题的正文色都接近中性灰（色相未定义），任何
 *   `calc(h + …)` 的写法都会失败。
 * - 槽位固定而非按角色总数均分 —— 加一个角色不会让已有角色的颜色全部改变；作者调整声明
 *   顺序才会换色，这是可预期的。
 *
 * chroma `0.11`：足够分辨、又不至于在正文里刺眼。
 */
export function slotColor(index: number): string {
  return `oklch(from var(--kiny-text) l 0.11 ${SLOT_HUES[index % SLOT_HUES.length]})`
}

/**
 * 八个槽位色的 sRGB 近似（按 L=0.75 算出的 `oklch(… 0.11 <槽位色相>)`）。
 *
 * 真正生效的是 `slotColor` 那个式子——明度随主题正文色走，这里的定值只是**取色器的起始值**：
 * 编辑器里把某个角色从「自动」改成「固定色」时，得先有一个具体的 hex 放进 `<input type="color">`，
 * 而相对颜色语法在那里表达不了。取本槽位的近似色，作者看到的是「就是刚才那个颜色，现在钉住了」，
 * 而不是凭空冒出来一个灰。
 */
export const SLOT_HEX_APPROX = ['#e790ab', '#e89772', '#c9ab56', '#90be76', '#4ec5b1', '#54bce2', '#93aaf4', '#c898de']

/** 第 n 个槽位的自动色在取色器里的起始 hex。 */
export function slotHexApprox(index: number): string {
  return SLOT_HEX_APPROX[index % SLOT_HEX_APPROX.length]!
}

/** 角色名 / 简称里不允许出现的字符：尖括号会让标记闭不上，冒号会让两种写法互相咬。 */
const FORBIDDEN_IN_NAME = /[<>:：\r\n]/

/**
 * 顶层保留名，不得用作角色名。
 *
 * 顶层形状按「有没有 `characters` 键」判：一个叫「characters」的角色会把整份文件判成两层形状。
 * `options` 一并保留——两种形状下同一个名字的含义不该不同（否则作者一勾「不显示角色名」，
 * 他那个叫「options」的角色就悄悄变成了设置块）。编辑器对这两个名字给提示。
 */
const RESERVED_NAMES = new Set(['characters', 'options'])

/** 普通对象（非 null、非数组）才是合法的映射；其余一律当作没有。 */
function plainObject(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

/** 取一个可用的简称：非空、无禁用字符；否则当作没写。 */
function readAbbr(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const abbr = v.trim()
  if (abbr === '' || FORBIDDEN_IN_NAME.test(abbr)) return undefined
  return abbr
}

/**
 * 相对颜色语法 `oklch(from …)` 是否可用（旧 WebView——尤其老版本 Android WebView——可能不支持）。
 * 模块级探测一次：同一次运行里结果不会变，而这函数在渲染路径上会被反复问到。
 */
let probed: boolean | null = null
export function supportsRelativeColor(): boolean {
  if (probed === null) {
    probed = typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
      && CSS.supports('color', 'oklch(from white l c h)')
  }
  return probed
}

/**
 * `characters.json` 文本 → 角色设定。**任何解析失败都返回空表、绝不抛**——着色是锦上添花，
 * 不该让作品打不开。形状不对的单条被丢弃、其余照常（编辑器里另给作者提示）。
 *
 * 两种合法的顶层形状，**判据是顶层有没有 `characters` 键**：
 * - 只声明角色时是扁平映射：`{"大虎": {"color": "red"}}`；
 * - 需要作品级选项时分两层：`{"options": {...}, "characters": {...}}`。
 *
 * `autoColor` 为假（相对颜色语法不可用）时，没写死颜色的角色**留在表里但不带颜色**——
 * 标记的隐藏与简称归一跟颜色无关，不能连角色一起丢掉。缺省按运行环境探测。
 */
export function parseCharacters(
  text: string | null | undefined,
  opts?: { autoColor?: boolean },
): CharacterTable {
  const autoColor = opts?.autoColor ?? supportsRelativeColor()
  if (typeof text !== 'string' || text.trim() === '') return EMPTY_CHARACTERS
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return EMPTY_CHARACTERS }
  const raw = plainObject(parsed)
  if (raw === null) return EMPTY_CHARACTERS

  // 两层形状：`characters` 不是对象时当作没有角色，但 `options` 仍照读——两者互不牵连。
  const twoLevel = Object.prototype.hasOwnProperty.call(raw, 'characters')
  const entries = twoLevel ? plainObject(raw.characters) ?? {} : raw
  // 选项形状不对（不是对象 / showNames 不是布尔）→ 该选项当作没写，回落默认。
  const showNamesRaw = twoLevel ? plainObject(raw.options)?.showNames : undefined
  const showNames = typeof showNamesRaw === 'boolean' ? showNamesRaw : true

  const byName = new Map<string, CharacterInfo>()
  const declaredAbbrs: { name: string; abbr: string }[] = []
  let slot = 0
  for (const [name, value] of Object.entries(entries)) {
    if (name === '' || FORBIDDEN_IN_NAME.test(name) || RESERVED_NAMES.has(name)) continue
    const entry = plainObject(value)
    if (entry === null) continue
    const written = entry.color
    const color = typeof written === 'string' && written.trim() !== ''
      ? written.trim()
      : autoColor ? slotColor(slot) : undefined
    // 写死颜色的角色照常占一个槽：作者后来把它改成自动分配时，别人的颜色不跟着跳。
    slot += 1
    const abbr = readAbbr(entry.abbr)
    byName.set(name, { ...(color !== undefined ? { color } : {}), ...(abbr !== undefined ? { abbr } : {}) })
    if (abbr !== undefined) declaredAbbrs.push({ name, abbr })
  }

  // 简称索引在这里一次性解掉两种冲突，下游只管查表：
  // ① 某个串同时是甲的全名与乙的简称 → 判给甲（全名优先）；② 两人撞同一简称 → 先声明者胜。
  const byAbbr = new Map<string, string>()
  for (const { name, abbr } of declaredAbbrs) {
    if (byName.has(abbr) || byAbbr.has(abbr)) continue
    byAbbr.set(abbr, name)
  }
  return { byName, byAbbr, showNames }
}
