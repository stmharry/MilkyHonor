import { saveMatch } from '../server/history-match.ts'
import type { Completion } from '../server/matched.ts'
import { outcomes } from '../server/online.ts'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import type { Outcome } from '../src/progression.ts'
import type { Frame } from '../src/sim/types.ts'
import { D1Accounts } from './accounts.ts'
import { database, type DatabaseEnv } from './db.ts'
import { D1History } from './history.ts'
import { putState, readState } from './state.ts'
import { call, fault, heartbeat, type CompletionNotice } from './transport.ts'

interface Job {
  notice: CompletionNotice
  code: string
  results: [string, Outcome][]
  archive?: { match: SavedMatch; timeline: Timeline }
}

interface Env extends DatabaseEnv {
  BUCKET: R2Bucket
  LOBBY: Fetcher
}

// Numeric targets index the immutable results array. Only this small list
// changes as writes finish, even when the timeline spans many KV entries.
interface Step {
  target: number | 'notice' | 'archive' | 'letter'
  failures: number
  at: number
}

const initial = (target: Step['target']): Step => ({ target, failures: 0, at: Date.now() })
const active = (step: Step) => step.target === 'letter' || step.failures < 8

function plan(job: Job) {
  const steps = job.results.map((_, i) => initial(i))
  steps.push(initial('notice'))
  if (job.archive) steps.push(initial('archive'))
  return steps
}

// The terminal tick records the whole job before starting any network I/O.
// Every downstream write uses the original match ID, including after an
// eviction or a successful write whose response never reached the object.
export class Settlement {
  private readonly jobs = new Map<string, Step[]>()
  private readonly writing = new Set<Step>()

  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {
    const { kv } = ctx.storage
    // Old outboxes and newly captured jobs have no progress checkpoint yet.
    for (const id of kv.get<string[]>('jobs') ?? [])
      this.jobs.set(id, kv.get<Step[]>('progress:' + id) ?? plan(this.read(id)))
  }

  private read(id: string) {
    return readState<Job>(this.ctx.storage, 'result:' + id)!
  }

  get pending() {
    return this.jobs.size > 0
  }

  next(): number {
    let next = Infinity
    for (const steps of this.jobs.values())
      for (const step of steps)
        if (active(step)) next = Math.min(next, this.writing.has(step) ? Date.now() + heartbeat : step.at)
    return next
  }

  capture = (
    frame: Frame,
    timeline: Timeline,
    seats: ReadonlySet<number>,
    accounts: ReadonlyMap<number, string> | undefined,
    details: Completion,
  ) => {
    const { id, code } = details
    if (this.jobs.has(id)) return
    const match = !details.queue && saveMatch(frame, timeline, seats, Date.now(), accounts)
    const notice: CompletionNotice = { id, seats: [] }
    for (const player of frame.roster) {
      const account = accounts?.get(player.id)
      if (account && !player.bot && (player.team === 0 || player.team === 1))
        notice.seats.push({ seat: player.id, account, team: player.team })
    }
    const job: Job = {
      code,
      notice,
      results: accounts ? [...outcomes(frame, accounts, details)] : [],
      ...(match && { archive: { match, timeline } }),
    }
    const storage = this.ctx.storage
    storage.transactionSync(() => {
      putState(storage, 'result:' + id, job)
      storage.kv.put('jobs', [...this.jobs.keys(), id])
    })
    this.jobs.set(id, plan(job))
    this.drain()
  }

  drain() {
    const now = Date.now()
    for (const [id, steps] of this.jobs) {
      let job: Job | undefined
      for (const step of steps) {
        if (!active(step) || step.at > now || this.writing.has(step)) continue
        job ??= this.read(id)
        this.ctx.waitUntil(this.publish(id, job, steps, step).catch(() => fault('settlement.retry')))
      }
    }
  }

  private async publish(id: string, job: Job, steps: Step[], step: Step) {
    this.writing.add(step)
    let done = false
    try {
      await this.write(id, job, steps, step.target)
      done = true
    } catch {
      step.at = Date.now() + Math.min(300_000, heartbeat * 2 ** step.failures)
      step.failures++
      fault('settlement.retry')
    } finally {
      this.writing.delete(step)
    }

    // All concurrent writers for a match share this list. Checkpoint each
    // response synchronously, without waiting for any sibling to finish.
    const { storage } = this.ctx
    if (done && (step.target === 'letter' || steps.length === 1)) {
      storage.transactionSync(() => {
        storage.kv.put('jobs', [...this.jobs.keys()].filter((key) => key !== id))
        storage.kv.delete('progress:' + id)
        putState(storage, 'result:' + id, undefined)
      })
      this.jobs.delete(id)
      return
    }
    if (done) steps.splice(steps.indexOf(step), 1)
    const letter = !steps.some(active) && initial('letter')
    if (letter) steps.push(letter)
    storage.kv.put('progress:' + id, steps)
    if (letter) await this.publish(id, job, steps, letter)
  }

  private async write(id: string, job: Job, steps: Step[], target: Step['target']) {
    const { BUCKET, LOBBY } = this.env
    if (typeof target === 'number') {
      const [owner, outcome] = job.results[target]
      return new D1Accounts(database(this.env)).settle(owner, outcome, job.code)
    }
    if (target === 'notice') return call(LOBBY, '/complete', job.notice)
    if (target === 'archive')
      return new D1History(database(this.env), BUCKET).add(job.archive!.match, job.archive!.timeline)

    const remaining = new Set(steps.map((step) => step.target))
    const body = JSON.stringify({
      id,
      code: job.code,
      results: job.results.filter((_, i) => remaining.has(i)),
      ...(remaining.has('notice') && { notice: job.notice }),
      ...(remaining.has('archive') && { archive: job.archive }),
    })
    const stored = await BUCKET.put('dead-letters/' + id + '.json', body, {
      httpMetadata: { contentType: 'application/json' },
    })
    if (!stored) throw Error('Missing settlement dead letter')
    fault('settlement.dead_letter')
  }
}
