import type { QueueDO } from './queue.ts'
import { isLocationHint, majorityHint, type LocationHint } from './visitors.ts'

export type Shard = 'global' | LocationHint

export function queueShard(mode: unknown, hint: unknown): Shard {
  return mode === 'regional' && isLocationHint(hint) ? hint : 'global'
}

export function queueStub(namespace: DurableObjectNamespace<QueueDO>, shard: Shard) {
  return shard === 'global' ? namespace.getByName('global') : namespace.getByName(shard, { locationHint: shard })
}

export function roomHint(shard: Shard, hints: readonly (LocationHint | undefined)[]): LocationHint | undefined {
  return shard === 'global' ? majorityHint(hints) : shard
}
