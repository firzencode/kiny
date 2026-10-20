import { describe, it, expect, vi } from 'vitest'
import { copyStorageValue, encodeStorageRecord, decodeStorageRecord } from './json'

describe('storage JSON contract', () => {
  it('distinguishes missing from stored null without aliasing', () => {
    expect(decodeStorageRecord(null)).toEqual({ found: false })
    expect(decodeStorageRecord('{"version":1,"value":null}')).toEqual({ found: true, value: null })
    expect(encodeStorageRecord(3)).toBe('{"version":1,"value":3}')
    const original = { endings: ['true'], nested: { count: 2 } }
    const encoded = encodeStorageRecord(original)
    original.endings.push('bad')
    const read = decodeStorageRecord(encoded)
    expect(read).toEqual({ found: true, value: { endings: ['true'], nested: { count: 2 } } })
    if (read.found) (read.value as typeof original).endings.push('other')
    expect(decodeStorageRecord(encoded)).toEqual({ found: true, value: { endings: ['true'], nested: { count: 2 } } })
  })
  it('roundtrips JSON trees including null-prototype records and canonical zero', () => {
    const record = Object.assign(Object.create(null), { a: [true, null, 1.5, '中文', -0] })
    expect(decodeStorageRecord(encodeStorageRecord(record))).toEqual({ found: true, value: { a: [true, null, 1.5, '中文', 0] } })
    expect(Object.is(copyStorageValue(-0), -0)).toBe(false)
    const child = { n: 1 }
    expect(copyStorageValue([child, child])).toEqual([{ n: 1 }, { n: 1 }])
  })
  it.each([undefined, Infinity, NaN, 1n, Symbol('x'), () => 1, new Date(), new Map(), [undefined], Array(1), { a: undefined }, { [Symbol()]: 1 }])('rejects unsupported data %s', (value) => {
    expect(() => copyStorageValue(value)).toThrow()
  })
  it('rejects cycles and accessors without invoking getters or toJSON', () => {
    const cyclic: unknown[] = []; cyclic.push(cyclic)
    expect(() => copyStorageValue(cyclic)).toThrow()
    const getter = vi.fn(() => 1), toJSON = vi.fn(() => ({}))
    expect(() => copyStorageValue(Object.defineProperty({}, 'x', { enumerable: true, get: getter }))).toThrow()
    expect(() => copyStorageValue({ toJSON })).toThrow()
    expect(getter).not.toHaveBeenCalled(); expect(toJSON).not.toHaveBeenCalled()
  })
  it('copies special own keys without changing prototypes', () => {
    const value = JSON.parse('{"__proto__":{"storagePolluted":true},"constructor":3}')
    const read = decodeStorageRecord(encodeStorageRecord(value))
    expect(read).toEqual({ found: true, value })
    expect(Object.prototype).not.toHaveProperty('storagePolluted')
  })
  it.each(['oops', 'null', '{}', '{"version":2,"value":0}', '{"version":1}', '{"version":1,"value":1e999}'])('rejects corrupt record %s', raw => {
    expect(() => decodeStorageRecord(raw)).toThrow()
    try { decodeStorageRecord(raw) } catch (e) { expect(e).toMatchObject({ code: 'corrupt' }) }
  })
})
