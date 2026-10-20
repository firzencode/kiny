import { StorageFault } from './types'
import type { JsonValue, StorageRead } from './types'

/** Validate data descriptors before copying: never execute author accessors or toJSON. */
export function copyStorageValue(value: unknown): JsonValue {
  const path = new Set<object>()
  const invalid = (): never => { throw new StorageFault('invalid-value', '持久化值必须是 JSON 数据：不支持访问器、实例、循环或非 JSON 值') }
  function copy(v: unknown): JsonValue {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v
    if (typeof v === 'number') return Number.isFinite(v) ? (v === 0 ? 0 : v) : invalid()
    if (typeof v !== 'object' || path.has(v)) return invalid()
    const array = Array.isArray(v)
    const proto: unknown = Object.getPrototypeOf(v)
    if (!array && proto !== null && proto !== Object.prototype) return invalid()
    path.add(v)
    try {
      const descriptors = Object.getOwnPropertyDescriptors(v)
      if (Reflect.ownKeys(descriptors).some(k => typeof k !== 'string')) return invalid()
      if (array) {
        const length = (v as unknown[]).length
        if (Object.keys(descriptors).length !== length + 1) return invalid()
        const result: JsonValue[] = []
        for (let i = 0; i < length; i++) {
          const d = descriptors[String(i)]
          if (!d || !('value' in d) || !d.enumerable) return invalid()
          result.push(copy(d.value))
        }
        return result
      }
      const result: { [key: string]: JsonValue } = Object.create(null)
      for (const key of Object.keys(descriptors)) {
        const d = descriptors[key]!
        if (!('value' in d) || !d.enumerable) return invalid()
        Object.defineProperty(result, key, { value: copy(d.value), enumerable: true, writable: true, configurable: true })
      }
      return result
    } finally { path.delete(v) }
  }
  return copy(value)
}
export function encodeStorageRecord(value: JsonValue): string {
  return JSON.stringify({ version: 1, value: copyStorageValue(value) })
}
export function decodeStorageRecord(raw: string | null): StorageRead {
  if (raw === null) return { found: false }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        (parsed as {version?:unknown}).version !== 1 || !Object.hasOwn(parsed, 'value')) throw new Error('record')
    return { found: true, value: copyStorageValue((parsed as {value:unknown}).value) }
  } catch {
    throw new StorageFault('corrupt', '持久化记录损坏或版本不受支持')
  }
}
