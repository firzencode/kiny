import { readFileSync } from 'node:fs'

export function extractMarkdownCodeBlock(markdown: string, marker: string): string {
  const matches = [...markdown.matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[^\S\r\n]*$/gm)]
    .map((match) => match[1]!)
    .filter((body) => body.includes(marker))

  if (matches.length !== 1) {
    throw new Error(
      `应当恰好找到一个包含 ${JSON.stringify(marker)} 的 Markdown 代码块，实际找到 ${matches.length} 个`,
    )
  }

  return matches[0]!
}

const kinSpec = readFileSync(new URL('../../../docs/reference/kin_spec_draft.md', import.meta.url), 'utf8')

export const KIN_SPEC_SECTION_14 = extractMarkdownCodeBlock(kinSpec, '// 雾港之夜 —— main.kin')
