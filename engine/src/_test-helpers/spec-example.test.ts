import { describe, expect, it } from 'vitest'
import { extractMarkdownCodeBlock } from './spec-example'

describe('extractMarkdownCodeBlock', () => {
  it('返回正文含 marker 的唯一围栏代码块', () => {
    const markdown = [
      '散文里也可能出现 stable-example-marker。',
      '',
      '```kin',
      '// stable-example-marker',
      '-> END',
      '```',
    ].join('\n')

    expect(extractMarkdownCodeBlock(markdown, 'stable-example-marker')).toBe(
      '// stable-example-marker\n-> END',
    )
  })

  it('忽略只出现在围栏外的 marker', () => {
    const markdown = ['stable-example-marker', '```kin', '-> END', '```'].join('\n')

    expect(() => extractMarkdownCodeBlock(markdown, 'stable-example-marker')).toThrow(
      '应当恰好找到一个包含 "stable-example-marker" 的 Markdown 代码块，实际找到 0 个',
    )
  })

  it('拒绝多个包含同一 marker 的围栏代码块', () => {
    const markdown = [
      '```kin',
      'stable-example-marker',
      '```',
      '```text',
      'stable-example-marker',
      '```',
    ].join('\n')

    expect(() => extractMarkdownCodeBlock(markdown, 'stable-example-marker')).toThrow(
      '应当恰好找到一个包含 "stable-example-marker" 的 Markdown 代码块，实际找到 2 个',
    )
  })
})
