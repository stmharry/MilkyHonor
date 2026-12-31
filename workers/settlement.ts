import { saveMatch } from '../server/history-match.ts'
import type { Completion } from '../server/matched.ts'
import { outcomes } from '../server/online.ts'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import type { Outcome } from '../src/progression.ts'
import type { Frame } from '../src/sim/types.ts'
import { D1Accounts } from './accounts.ts'
import { D1History } from './history.ts'
import { putState, readState } from './state.ts'
import { call, fault, type CompletionNotice } from './transport.ts'

interface Job {
  notice: CompletionNotice
  code: string
  results: [string, Outcome][]
  archive?: { match: SavedMatch; timeline: Timeline }
}

interface Env {
  DB: D1Database
  BUCKET: R2Bucket
  LOBBY: Fetcher
}

// The terminal tick records the whole job before starting any network I/O.
// Every downstream write uses the original match ID, including after an
// eviction or a successful write whose response never reached the object.
export class Settlement {
  private writing = false
  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {}

  private get jobs() {
    return this.ctx.storage.kv.get<string[]>('jobs') ?? []
  }
  get pending() {
    return !!this.jobs.length
  }

  capture = (
    frame: Frame,
    timeline: Timeline,
    seats: ReadonlySet<number>,
    accounts: ReadonlyMap<number, string> | undefined,
    details: Completion,
  ) => {
    const { id, code } = details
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
      storage.kv.put('jobs', [...this.jobs, id])
    })
    this.drain()
  }

  drain() {
    if (this.writing || !this.pending) return
    this.writing = true
    this.ctx.waitUntil(
      this.publish()
        .catch(() => fault('settlement.retry'))
        .finally(() => {
          this.writing = false
        }),
    )
  }

  private async publish() {
    const accounts = new D1Accounts(this.env.DB)
    const history = new D1History(this.env.DB, this.env.BUCKET)
    const storage = this.ctx.storage
    while (this.pending) {
      const id = this.jobs[0]
      const job = readState<Job>(storage, 'result:' + id)!
      for (const [owner, outcome] of job.results) await accounts.settle(owner, outcome, job.code)
      await call(this.env.LOBBY, '/complete', job.notice)
      if (job.archive) await history.add(job.archive.match, job.archive.timeline)
      storage.transactionSync(() => {
        storage.kv.put(
          'jobs',
          this.jobs.filter((key) => key !== id),
        )
        putState(storage, 'result:' + id, undefined)
      })
    }
  }
}
