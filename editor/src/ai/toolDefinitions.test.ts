import { describe, it, expect } from 'vitest'
import { ACTION_MANIFEST, manifestToJsonSchema } from './actionManifest'
import { TOOL_DEFINITIONS } from './toolDefinitions'

describe('动作清单 → provider tool 投影', () => {
  it('把每条 manifest 的名称、描述与 JSON schema 原样投影', () => {
    expect(TOOL_DEFINITIONS).toEqual(ACTION_MANIFEST.map((command) => ({
      name: command.name,
      description: command.desc,
      parameters: manifestToJsonSchema(command),
    })))
  })
})
