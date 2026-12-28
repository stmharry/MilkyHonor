import type { Claim } from '../progression.ts'
import { HERO_IDS, MODES } from '../sim/types.ts'
import type { Match } from './profile.ts'

const key = 'honor-of-milky.rewards.v1'
const maxPending = 32

function valid(value: unknown): value is Claim {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 6) return false
  const c = value as Claim
  const age = Date.now() - c.at
  return (
    typeof c.id === 'string' &&
    /^[\w-]{16,64}$/.test(c.id) &&
    Number.isSafeInteger(c.at) &&
    age >= -300_000 &&
    age <= 7 * 86_400_000 &&
    Number.isInteger(c.seconds) &&
    c.seconds >= 15 &&
    c.seconds <= 5400 &&
    HERO_IDS.includes(c.hero) &&
    MODES.includes(c.mode) &&
    typeof c.won === 'boolean'
  )
}

export function reward({ at, seconds, mode, hero, won }: Match): Claim | undefined {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
  const claim = { id, at, seconds, mode, hero, won }
  if (valid(claim)) return claim
}

// Only the result button writes this tab-local handoff. A regular login, a
// cancelled callback or a reload without a callback must not redeem it later.
export function offerReward(claim?: Claim) {
  try {
    if (claim) sessionStorage.setItem(key, JSON.stringify(claim))
    else sessionStorage.removeItem(key)
  } catch {
    // Sign-in itself may still work with cookies.
  }
}

export function takeReward(): Claim | undefined {
  try {
    const raw = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    const claim = raw && JSON.parse(raw)
    if (valid(claim)) return claim
  } catch {
    // Ignore malformed or inaccessible tab data.
  }
}

/** Retain the same id through lost responses, offline reloads and rate limits. */
export class Rewards {
  private key: string
  private memory?: Claim[]

  constructor(id: string) {
    this.key = key + '.' + id
  }

  private read(): Claim[] {
    if (this.memory) return this.memory.filter(valid)
    try {
      const raw = localStorage.getItem(this.key)
      const list = raw && JSON.parse(raw)
      if (Array.isArray(list)) return list.slice(-maxPending).filter(valid)
    } catch {
      // Fall back to this session.
    }
    return []
  }

  private write(list: Claim[]) {
    try {
      if (list.length) localStorage.setItem(this.key, JSON.stringify(list))
      else localStorage.removeItem(this.key)
      this.memory = undefined
    } catch {
      this.memory = list
    }
  }

  add(claim: Claim) {
    const list = this.read()
    if (!list.some((c) => c.id === claim.id)) this.write([...list, claim].slice(-maxPending))
  }

  next(): Claim | undefined {
    return this.read()[0]
  }

  remove(id: string) {
    this.write(this.read().filter((c) => c.id !== id))
  }
}
