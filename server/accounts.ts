import type { Stats } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { COIN_GIFT, DAILY_CLAIMS, DAILY_GIFTS, giftable, type SocialAction, type SocialReply } from '../src/social.ts'
import { accountId, deliver, mailbox, parseSocial, Relationships, trimHistory } from './social.ts'
import type { LivePresence } from './presence.ts'
import { AccountFiles, directory, loadPrivate, replace, syncDirectory, type Change } from './account-files.ts'
import { masteryLevel, rollCareer, type MasteryLevel } from '../src/career.ts'
import { handleKey } from '../src/handle.ts'
import { isPremium, type Cosmetic } from '../src/meta/cosmetics.ts'
import { MAX_BYTES, prices } from '../src/meta/profile.ts'
import type { Ladder } from '../src/progression.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import { ladder } from './season.ts'
import {
  applyAccountUpdate, credit, freshAccount, grantRewards, parseAccount, renameAccount,
  type AccountMutation, type AccountRecord,
} from './account-rules.ts'
import { AccountOperations } from './account-store.ts'

export { validClaim, validOutfit, type AccountSnapshot } from './account-rules.ts'

const uint = (n: number) => Number.isSafeInteger(n) && n >= 0

// Reserve every participant before yielding, in canonical account order.
// A purchase, rename or settlement shares the same queue as the wallet it
// changes. Disjoint gifts can commit concurrently without nested locks.
const pending = new Map<string, Promise<void>>()
function serialized<T>(files: string | string[], job: () => Promise<T>) {
  const keys = [...new Set(typeof files === 'string' ? [files] : files)].sort()
  const result = Promise.all(keys.map(file => pending.get(file))).then(job)
  const clear = () => {
    for (const file of keys) if (pending.get(file) === done) pending.delete(file)
  }
  const done = result.then(clear, clear)
  for (const file of keys) pending.set(file, done)
  return result
}

async function load(file: string): Promise<{ record: AccountRecord; info?: Stats }> {
  const stored = await loadPrivate(file, MAX_BYTES)
  return stored ? { record: parseAccount(stored.data), info: stored.info } : { record: freshAccount() }
}

type HandleListener = (id: string, handle: string) => void

class DirectoryState {
  readonly files: AccountFiles
  readonly graph: Relationships
  constructor(dir: string) {
    this.files = new AccountFiles(dir)
    this.graph = new Relationships(dir, this.files)
  }
  readonly cards = new Map<string, { revision: number; stars: number; items: Cosmetic[] }>()
  ready?: Promise<void>
  handles = new Map<string, string>()
  owners = new Map<string, string>()
  // The socket loop never reads files. Keep only the permanent, account-only
  // subset and update it in the same per-file queue as the wallet.
  wardrobe = new Map<string, readonly Cosmetic[]>()
  tiers = new Map<string, Partial<Record<HeroId, MasteryLevel>>>()
  indexPublic(id: string, { profile, career, ranked, revision }: AccountRecord) {
    this.cards.set(id, { stars: ranked.stars, items: profile.owned.filter(giftable), revision })
    const levels: Partial<Record<HeroId, MasteryLevel>> = {}
    for (const hero of HERO_IDS) {
      const xp = career.mastery[hero]
      if (xp !== undefined) levels[hero] = masteryLevel(xp)
    }
    if (Object.keys(levels).length) this.tiers.set(id, levels)
    else this.tiers.delete(id)
    const unlocked = profile.owned.filter(isPremium)
    if (unlocked.length) this.wardrobe.set(id, unlocked)
    else this.wardrobe.delete(id)
  }
  listeners = new Set<HandleListener>()
  handleVersion = 0
  boardVersion = 0
  pendingRename?: { id: string; handle: string }

  async finishRename(dir: string) {
    if (!this.pendingRename) return
    const { id, handle } = this.pendingRename
    // A failed directory sync leaves the new file visible. Keep both names
    // reserved until a retry confirms durability, then notify observers once.
    const key = handleKey(handle)
    this.owners.set(key, id)
    await syncDirectory(dir)
    this.pendingRename = undefined
    const previous = this.handles.get(id)
    const oldKey = previous && handleKey(previous)
    if (oldKey && oldKey !== key) this.owners.delete(oldKey)
    this.handles.set(id, handle)
    this.handleVersion++
    this.boardVersion++
    for (const listener of [...this.listeners]) {
      try {
        void Promise.resolve(listener(id, handle)).catch(() => {})
      } catch {
        // An observer cannot undo a durable claim or skip the next observer.
      }
    }
  }
}

const directories = new Map<string, DirectoryState>()

export class Accounts extends AccountOperations {
  private readonly dir: string
  private readonly state: DirectoryState
  private board?: { version: number; until: number; entries: ReturnType<Accounts['readStandings']> }
  constructor(
    dir: string,
    private readonly now: () => number = Date.now,
  ) {
    super('current')
    this.dir = resolve(dir)
    this.state = directories.get(this.dir) ?? new DirectoryState(this.dir)
    directories.set(this.dir, this.state)
  }

  private file(id: string, subdir = '') {
    if (!accountId(id)) throw Error('Invalid account ID')
    return join(this.dir, subdir, id + '.json')
  }

  private async accountIds() {
    await this.state.files.ready()
    await directory(this.dir)
    return (await readdir(this.dir))
      .filter((name) => /^[0-9a-f]{24}\.json$/.test(name))
      .sort()
      .map((name) => name.slice(0, -5))
  }

  private async hydrate() {
    const handles = new Map<string, string>()
    const owners = new Map<string, string>()
    // Never offer a name from an incomplete scan. Only publish a complete index.
    for (const id of await this.accountIds()) {
      const file = this.file(id)
      const record = await serialized(file, async () => {
        const { record } = await load(file)
        this.state.indexPublic(id, record)
        return record
      })
      if (!record.handle) continue
      const key = handleKey(record.handle)
      if (owners.has(key)) throw Error('Duplicate account handle')
      handles.set(id, record.handle)
      owners.set(key, id)
    }
    this.state.handles = handles
    this.state.owners = owners
  }

  ready(): Promise<void> {
    this.state.ready ??= this.hydrate().catch((error) => {
      this.state.ready = undefined
      throw error
    })
    return this.state.ready
  }

  handleFor(id: string): string | undefined {
    return this.state.handles.get(id)
  }

  private async socialReady() {
    await this.ready()
    await this.state.graph.start()
  }

  // Only used on the host for post-match suggestions. A sent request
  // suppresses a second button, but never makes a public friend card.
  async friends(id: string): Promise<string[]> {
    const file = this.file(id)
    await this.socialReady()
    return serialized(file, async () => {
      await this.state.files.ready([id])
      return this.state.graph.consent(id)
    })
  }

  async setFriend(id: string, other: string, add: boolean): Promise<boolean> {
    if (!accountId(id) || !accountId(other) || id === other || typeof add !== 'boolean') return false
    await this.socialReady()
    return serialized([this.file(id), this.file(other)], async () => {
      await this.state.files.ready([id, other])
      if (add && (!this.handleFor(id) || !this.handleFor(other))) return false
      const error = await this.state.graph.change(id, other, add ? 'request' : 'forget')
      return !error || error === 'already_pending' || error === 'already_friends'
    })
  }

  async social(id: string, raw?: SocialAction, live?: LivePresence): Promise<SocialReply> {
    const file = this.file(id)
    const action = parseSocial(raw)
    if (raw !== undefined && !action) return { ok: false, error: 'invalid' }
    await this.socialReady()
    const { graph, files, owners, cards } = this.state
    const key = action && 'name' in action && handleKey(action.name)
    const other = key && owners.get(key)
    const ids = other ? [id, other] : [id]
    return serialized<SocialReply>(other ? [file, this.file(other)] : file, async () => {
      await files.ready(ids)
      const handle = (key: string) => this.handleFor(key)
      const me = handle(id)
      if (!me) return { ok: false, error: 'handle_required' }
      if (key && (!other || owners.get(key) !== other || handleKey(handle(other) ?? '') !== key)) {
        // Only the rate-limited friend request flow should distinguish an
        // unclaimed nickname from a player outside the caller's friend list.
        const privateAction = action && ['invite', 'owned', 'gift', 'coins', 'remove'].includes(action.kind)
        return { ok: false, error: privateAction ? 'not_friends' : 'not_found' }
      }
      if (other === id) return { ok: false, error: 'self' }
      live?.pulse(id)
      const now = this.now()
      if (!uint(now)) throw Error('Invalid account clock')
      await directory(this.dir)
      const inbox = await mailbox(this.dir, id, now)
      const mail = inbox.value
      const extra: Omit<Extract<SocialReply, { ok: true }>, 'ok' | 'state'> = {}
      if (action && other) {
        switch (action.kind) {
          case 'request': case 'accept': case 'decline': case 'cancel': case 'remove': {
            const error = await graph.change(id, other, action.kind)
            if (error) return { ok: false, error }
            if (action.kind === 'remove') live?.remove(id, other)
            break
          }
          case 'owned': case 'invite': case 'gift': case 'coins': {
            if (!graph.mutual(id, other)) return { ok: false, error: 'not_friends' }
            await graph.check(id, other)
            if (action.kind === 'owned') extra.owned = [...(cards.get(other)?.items ?? [])]
            else if (action.kind === 'invite') {
              const error = live ? live.invite(id, other, action.target, action.code) : 'no_room'
              if (error) return { ok: false, error }
            } else {
              const target = await mailbox(this.dir, other, now)
              const error = deliver(inbox, target, me, handle(other)!, other, action, now)
              if (error) return { ok: false, error }
              if (action.kind === 'coins') await files.commit([inbox, target])
              else {
                const payer = await this.wallet(id, now)
                const receiver = await this.wallet(other, now)
                const cost = prices[action.item]
                if (receiver.value.profile.owned.includes(action.item)) return { ok: false, error: 'owned' }
                if (payer.value.profile.coins < cost) return { ok: false, error: 'insufficient' }
                payer.value.profile.coins -= cost
                receiver.value.profile.owned.push(action.item)
                await files.commit([payer, receiver, inbox, target])
                this.state.indexPublic(id, payer.value)
                this.state.indexPublic(other, receiver.value)
              }
            }
            break
          }
        }
      } else if (action?.kind === 'claim' || action?.kind === 'claimAll') {
        const wanted = new Set(action.kind === 'claim' ? [action.id] : action.ids)
        const coins = mail.received.filter(g => g.kind === 'coins' && !g.opened && wanted.has(g.id))
        // Keep any excess envelopes unopened for tomorrow, even on a retry.
        const count = Math.min(coins.length, DAILY_CLAIMS - mail.claims)
        if (count) {
          const wallet = await this.wallet(id, now)
          const amount = COIN_GIFT * count
          if (credit(wallet.value.profile, amount) !== amount) return { ok: false, error: 'limit_reached' }
          for (const gift of coins.slice(0, count)) gift.opened = true
          mail.claims += count
          trimHistory(mail)
          await files.commit([wallet, inbox])
          this.state.indexPublic(id, wallet.value)
        }
        extra.claimed = count
      } else if (action?.kind === 'open') {
        const gift = mail.received.find(g => g.id === action.id && g.kind === 'cosmetic')
        if (!gift) return { ok: false, error: 'not_found' }
        if (!gift.opened) {
          gift.opened = true
          trimHistory(mail)
          await files.commit([inbox])
        }
      } else if (action?.kind === 'dismiss') live?.dismiss(id, action.id)

      const { friends, incoming, outgoing } = graph.list(id)
      if (action?.kind === 'join') {
        const invite = live?.resolve(id, action.id, friends, handle)
        if (!invite) return { ok: false, error: 'expired' }
        extra.invite = invite
      }
      const names = (ids: string[]) => ids.flatMap(friend => handle(friend) ?? []).sort()
      if (action?.kind === 'owners') extra.owners = names([...friends].filter(friend =>
        cards.get(friend)?.items.includes(action.item)))
      const sentTo = new Set(mail.targets)
      return {
        ok: true, ...extra,
        state: {
          revision: cards.get(id)!.revision,
          friends: [...friends].flatMap(friend => {
            const name = handle(friend)
            return name ? [{
              name, stars: cards.get(friend)?.stars ?? 0, status: live?.status(friend) ?? 'offline',
              dailySent: sentTo.has(friend),
            }] : []
          }),
          incoming: names(incoming), outgoing: names(outgoing), received: mail.received, sent: mail.sent,
          giftsLeft: DAILY_GIFTS - mail.paid, claimsLeft: DAILY_CLAIMS - mail.claims,
          invites: live?.inbox(id, friends, handle) ?? [], destination: live?.destination(id) ?? null,
        },
      }
    })
  }

  // Stage a wallet change under the same locks as account.update. Do not
  // publish an index, advance a live balance or release locks until commit.
  private async wallet(id: string, now: number): Promise<Change & { value: AccountRecord }> {
    const file = this.file(id)
    const { record, info } = await load(file)
    if (!info || !record.handle || record.handle !== this.handleFor(id) || !uint(record.revision + 1))
      throw Error('Invalid gift account')
    grantRewards(record)
    rollCareer(record.career, now)
    record.revision++
    record.updatedAt = now
    return { file, info, value: record }
  }

  masteryFor(id: string, hero: HeroId): MasteryLevel {
    return this.state.tiers.get(id)?.[hero] ?? 1
  }

  wardrobeFor(id: string) {
    return this.state.wardrobe.get(id)
  }

  get handleVersion(): number {
    return this.state.handleVersion
  }

  subscribeHandles(fn: HandleListener): () => void {
    this.state.listeners.add(fn)
    return () => this.state.listeners.delete(fn)
  }

  protected async handleOwner(key: string) {
    await this.ready()
    return this.state.owners.get(key)
  }

  protected async reserveHandle(id: string, handle: string, key: string) {
    await this.ready()
    return serialized(this.dir, async () => {
      if (this.state.pendingRename) await this.state.finishRename(this.dir)
      const owner = this.state.owners.get(key)
      if (owner && owner !== id) return false
      await this.update(id, renameAccount(handle))
      return true
    })
  }

  protected update(id: string, mutation?: AccountMutation) {
    const file = this.file(id)
    return serialized(file, async () => {
      await this.state.files.ready([id])
      const { record, info } = await load(file)
      const previous = record.lastRanked?.id
      const previousHandle = record.handle
      const { changed, reply } = applyAccountUpdate(record, this.now(), mutation)
      if (!changed) return reply
      await replace(file, info, record)
      this.state.indexPublic(id, record)
      if (record.handle && record.handle !== previousHandle) {
        this.state.pendingRename = { id, handle: record.handle }
        await this.state.finishRename(this.dir)
      } else {
        await syncDirectory(this.dir)
        if (record.lastRanked?.id !== previous) this.state.boardVersion++
      }
      return reply
    })
  }

  private async readStandings() {
    const entries = []
    for (const id of await this.accountIds()) {
      const file = this.file(id)
      // Isolate corrupt or inaccessible records without rewriting them.
      const stored = await serialized(file, async () => {
        await this.state.files.ready([id])
        return load(file)
      }).catch(() => undefined)
      if (!stored?.record.player) continue
      const { handle, player, ranked } = stored.record
      entries.push({ id, ranked, avatar: player.avatar, name: handle ?? player.name })
    }
    return entries
  }

  async leaderboard(self?: string): Promise<Ladder> {
    // A burst of viewers shares one directory read. Only the input rows
    // are cached. A caller's personal placement is projected per response.
    const now = this.now()
    const version = this.state.boardVersion
    if (!this.board || version !== this.board.version || now >= this.board.until) {
      const board = { version, entries: this.readStandings(), until: Infinity }
      this.board = board
      void board.entries.then(
        () => {
          board.until = this.now() + 5_000
        },
        () => {
          if (this.board === board) this.board = undefined
        },
      )
    }
    return ladder(await this.board.entries, self)
  }
}
