type Bag = { order: number[]; last: number; state: number }

// Each stable script pool gets its own shuffle. A missed wave or a late
// spectator joining must not change the order of the kill commentary.
export class Rotation {
  private bags = new WeakMap<readonly unknown[], Bag>()

  constructor(private readonly seed = 0) {}

  pick<T>(pool: readonly T[], salt = 0): T {
    if (!pool.length) throw Error('Empty commentary pool')
    if (pool.length === 1) return pool[0]
    let bag = this.bags.get(pool)
    if (!bag) {
      const state = Math.imul(this.seed + 1, 2654435761) ^ Math.imul(salt + 1, 1597334677)
      bag = { order: [], last: -1, state }
      this.bags.set(pool, bag)
    }
    if (!bag.order.length) {
      const order = Array.from(pool, (_, index) => index)
      for (let i = order.length - 1; i > 0; i--) {
        bag.state = (Math.imul(1664525, bag.state) + 1013904223) >>> 0
        const j = Math.floor((bag.state / 4294967296) * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      const end = order.length - 1
      if (order[end] === bag.last) {
        ;[order[0], order[end]] = [order[end], order[0]]
      }
      bag.order = order
    }
    bag.last = bag.order.pop()!
    return pool[bag.last]
  }
}
