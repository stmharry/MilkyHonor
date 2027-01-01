// Keep the coordinator checkpoint and terminal outbox below the individual
// SQLite-backed KV value limit even for ten-player, full-duration timelines.
export function putState(storage: DurableObjectStorage, key: string, state: unknown, previous?: string) {
  const json = state === undefined ? '' : JSON.stringify(state)
  if (json === previous) return json
  const stride = 24000
  const count = Math.ceil(json.length / stride)
  storage.transactionSync(() => {
    const old = storage.kv.get<number>(key) ?? 0
    for (let i = 0; i < count; i++) storage.kv.put(key + ':' + i, json.slice(i * stride, (i + 1) * stride))
    for (let i = count; i < old; i++) storage.kv.delete(key + ':' + i)
    if (count) storage.kv.put(key, count)
    else storage.kv.delete(key)
  })
  return json
}

export function readState<T>(storage: DurableObjectStorage, key: string): T | undefined {
  const count = storage.kv.get<number>(key)
  if (!count) return
  let json = ''
  for (let i = 0; i < count; i++) json += storage.kv.get<string>(key + ':' + i)
  return JSON.parse(json)
}
