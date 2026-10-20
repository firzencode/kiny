export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
export type StorageRead = { found: false } | { found: true; value: JsonValue }
export type StorageFaultCode = 'unsupported' | 'unavailable' | 'quota' | 'corrupt' | 'invalid-key' | 'invalid-value' | 'history-mismatch'
export class StorageFault extends Error {
  constructor(readonly code: StorageFaultCode, message: string) { super(message); this.name = 'StorageFault' }
}
export interface StorageBackend {
  get(key: string): StorageRead
  set(key: string, value: JsonValue): void
  remove(key: string): void
}
export type StorageGetRequest = { site: string; key: string }
export type StorageSetRequest = StorageGetRequest & { value: JsonValue }
export interface StorageExecution {
  get(request: StorageGetRequest): StorageRead
  set(request: StorageSetRequest): void
  remove(request: StorageGetRequest): void
}
