import { describe, expect, it } from 'vitest'
import { COMMAND_CATALOG } from '@kiny/engine'
import { KIN_KNOWLEDGE } from './kinKnowledge'

describe('KIN_KNOWLEDGE 命令发现链', () => {
  it('短清单由 engine 目录覆盖全部签名和一句话用途', () => {
    for (const command of COMMAND_CATALOG) {
      expect(KIN_KNOWLEDGE).toContain(`${command.signature} — ${command.description}`)
    }
  })
})
