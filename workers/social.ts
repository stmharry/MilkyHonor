import { rollCareer } from '../src/career.ts'
import { handleKey, parseHandle } from '../src/handle.ts'
import { MAX_BYTES, prices } from '../src/meta/profile.ts'
import {
  COIN_GIFT, DAILY_CLAIMS, DAILY_GIFTS, SOCIAL_LIMIT, giftable,
  type SocialAction, type SocialError, type SocialReply,
} from '../src/social.ts'
import { credit, grantRewards, parseAccount, type AccountRecord } from '../server/account-rules.ts'
import type { LivePresence } from '../server/presence.ts'
import {
  accountId, decideConsent, deliver, parseConsent, parseMailbox, parseSocial, trimHistory,
  type Mail, type Relation,
} from '../server/social-rules.ts'
import type { D1Connection } from './db.ts'

type AccountRow = { id: string; data: string; revision: number; name: string | null; key: string | null }
type Member = AccountRow & { mail: string | null; mailRevision: number | null }
type Edge =
  | (AccountRow & { kind: 'friend' })
  | (Pick<AccountRow, 'id' | 'name' | 'key'> & { kind: 'incoming' | 'outgoing' })
type Pair = { mutual: number; sent: number; received: number; sentCount: number; otherReceivedCount: number }
type Extra = Omit<Extract<SocialReply, { ok: true }>, 'ok' | 'state'>
type Changes = { guards: D1PreparedStatement[]; writes: D1PreparedStatement[] }

const mailBytes = 1024 * 1024
const encoder = new TextEncoder()
const maxAttempts = 8
class StaleSocialRead extends Error {}

function checked(data: string, limit: number) {
  if (typeof data !== 'string' || encoder.encode(data).length > limit) throw Error('Invalid social record')
  return data
}

function decode(data: string, limit: number): unknown {
  try {
    return JSON.parse(checked(data, limit))
  } catch {
    // A JSON syntax error can include private fields or gift notes.
    throw Error('Invalid social record')
  }
}

const mutual = `SELECT b AS id FROM friends WHERE a = ?1
  UNION ALL SELECT a FROM friends WHERE b = ?1`
const outgoing = 'SELECT recipient AS id FROM friend_requests WHERE sender = ?1'
const incoming = 'SELECT sender AS id FROM friend_requests WHERE recipient = ?1'
const contacts = `SELECT e.id, e.kind, h.name, h.key, a.revision,
    CASE WHEN e.kind = 'friend' THEN a.data END AS data
  FROM (
    SELECT id, 'friend' AS kind FROM (${mutual})
    UNION ALL SELECT id, 'outgoing' FROM (${outgoing})
    UNION ALL SELECT id, 'incoming' FROM (${incoming})
  ) e JOIN handles h ON h.account_id = e.id JOIN accounts a ON a.id = e.id`

// The same pair predicates run in the read snapshot and again at commit.
// Use indexed probes in both directions, including the two legacy consent counts.
function pairSql(byName: boolean) {
  const target = byName ? '(SELECT account_id FROM handles WHERE key = ?2)' : '?2'
  return `SELECT
    EXISTS(SELECT 1 FROM friends WHERE a = min(?1, other) AND b = max(?1, other)) AS mutual,
    EXISTS(SELECT 1 FROM friend_requests WHERE sender = ?1 AND recipient = other) AS sent,
    EXISTS(SELECT 1 FROM friend_requests WHERE sender = other AND recipient = ?1) AS received,
    (SELECT count(*) FROM friends WHERE a = ?1 OR b = ?1) +
      (SELECT count(*) FROM friend_requests WHERE sender = ?1) AS sentCount,
    (SELECT count(*) FROM friends WHERE a = other OR b = other) +
      (SELECT count(*) FROM friend_requests WHERE recipient = other) AS otherReceivedCount
    FROM (SELECT ${target} AS other)`
}

function pairState(row: unknown) {
  const pair = row as Pair
  if (pair.mutual + pair.sent + pair.received > 1 || pair.sentCount > SOCIAL_LIMIT)
    throw Error('Invalid social graph')
  return pair
}

function account(row: AccountRow) {
  const record = parseAccount(decode(row.data, MAX_BYTES))
  if (!accountId(row.id) || record.revision !== row.revision || (record.handle ?? null) !== row.name ||
      (record.handle ? handleKey(record.handle) : null) !== row.key)
    throw Error('Invalid social account')
  return record
}

function mailbox(row: Member, now: number) {
  if ((row.mail === null) !== (row.mailRevision === null) ||
      (row.mailRevision !== null && (!Number.isSafeInteger(row.mailRevision) || row.mailRevision < 0)))
    throw Error('Invalid mail revision')
  return parseMailbox(row.mail === null ? undefined : decode(row.mail, mailBytes), row.id, now)
}

function wallet(record: AccountRecord, now: number) {
  if (!Number.isSafeInteger(record.revision + 1)) throw Error('Invalid gift account')
  grantRewards(record)
  rollCareer(record.career, now)
  record.revision++
  record.updatedAt = now
}

async function retry<T>(attempt: () => Promise<T>): Promise<T> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await attempt()
    } catch (error) {
      if (!(error instanceof StaleSocialRead)) throw error
    }
  }
  throw Error('Social contention')
}

/** D1 owns the graph and both ledgers. Only live presence belongs to LobbyDO. */
export class D1Social {
  constructor(
    private readonly db: D1Connection,
    private readonly now: () => number = Date.now,
  ) {}

  async friends(id: string): Promise<string[]> {
    if (!accountId(id)) throw Error('Invalid account ID')
    const { results } = await this.db.prepare(`${mutual} UNION ALL ${outgoing}`).bind(id).all<{ id: string }>()
    return parseConsent(results.map(row => row.id), id)
  }

  // A name lookup may read the target mailbox only for a mutual friend.
  private member(value: string, byName: boolean, reader?: string) {
    return this.db.prepare(`SELECT a.id, a.data, a.revision, h.key, h.name,
        g.data AS mail, g.revision AS mailRevision
      FROM accounts a LEFT JOIN handles h ON h.account_id = a.id
      LEFT JOIN gifts g ON g.account_id = a.id AND (a.id = ?2 OR EXISTS (
        SELECT 1 FROM friends WHERE a = min(?2, a.id) AND b = max(?2, a.id)
      ))
      WHERE ${byName ? 'h.key' : 'a.id'} = ?1`).bind(value, reader ?? null)
  }

  private guardAccount(id: string, row?: Member) {
    return this.db.prepare(`INSERT INTO mutation_guard(ok) VALUES (
      (SELECT revision FROM accounts WHERE id = ?1) IS ?2 AND
      (SELECT key FROM handles WHERE account_id = ?1) IS ?3 AND
      (SELECT name FROM handles WHERE account_id = ?1) IS ?4
    )`).bind(id, row?.revision ?? null, row?.key ?? null, row?.name ?? null)
  }

  private guardPair(id: string, other: string, pair: Pair, adding = false) {
    return this.db.prepare(`INSERT INTO mutation_guard(ok)
      SELECT mutual = ?3 AND sent = ?4 AND received = ?5 AND
        (?6 = 0 OR (sentCount < ?7 AND (received OR otherReceivedCount < ?7)))
      FROM (${pairSql(false)})`).bind(id, other, pair.mutual, pair.sent, pair.received, Number(adding), SOCIAL_LIMIT)
  }

  private change(tx: Changes, id: string, other: string, pair: Pair, kind: Relation): SocialError | undefined {
    const { mutual, sent, received, sentCount, otherReceivedCount } = pair
    const decision = decideConsent(kind, !!(mutual || sent), !!(mutual || received), sentCount, otherReceivedCount)
    if ('error' in decision) return decision.error
    if (decision.change === 'none') return
    tx.guards.push(this.guardPair(id, other, pair, decision.change !== 'delete'))
    const [a, b] = id < other ? [id, other] : [other, id]
    if (decision.change === 'request') {
      tx.writes.push(this.db.prepare('INSERT INTO friend_requests(sender, recipient) VALUES (?, ?)').bind(id, other))
    } else {
      if (sent || received) tx.writes.push(this.db.prepare(
        'DELETE FROM friend_requests WHERE sender = ? AND recipient = ?',
      ).bind(sent ? id : other, sent ? other : id))
      if (mutual) tx.writes.push(this.db.prepare('DELETE FROM friends WHERE a = ? AND b = ?').bind(a, b))
      if (decision.change === 'befriend')
        tx.writes.push(this.db.prepare('INSERT INTO friends(a, b) VALUES (?, ?)').bind(a, b))
    }
  }

  private guardMail(row: Member) {
    return this.db.prepare(`INSERT INTO mutation_guard(ok) VALUES (
      (SELECT revision FROM gifts WHERE account_id = ?) IS ?
    )`).bind(row.id, row.mailRevision)
  }

  private saveMail(tx: Changes, row: Member, mail: Mail) {
    const revision = (row.mailRevision ?? 0) + 1
    if (!Number.isSafeInteger(revision)) throw Error('Invalid mail revision')
    tx.guards.push(this.guardMail(row))
    tx.writes.push(this.db.prepare(`INSERT INTO gifts(account_id, data, revision) VALUES (?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET data = excluded.data, revision = excluded.revision`)
      .bind(row.id, checked(JSON.stringify(mail), mailBytes), revision))
  }

  private saveAccount(tx: Changes, id: string, record: AccountRecord) {
    tx.writes.push(this.db.prepare('UPDATE accounts SET data = ?, revision = ? WHERE id = ?')
      .bind(checked(JSON.stringify(record), MAX_BYTES), record.revision, id))
  }

  private async commit(tx: Changes, read?: D1PreparedStatement) {
    // A zero-row UPDATE cannot abort a batch. Fail its CHECK before the
    // first write, including when a previously absent mailbox now exists.
    try {
      return await this.db.batch<Edge>([...tx.guards, ...tx.writes, ...(read ? [read] : [])])
    } catch (error) {
      // Only a failed precondition is safe to replay. A lost reply could
      // already have committed, so never retry an arbitrary D1 failure.
      if (error instanceof Error && /CHECK constraint failed:\s*(?:ok\s*=\s*1|mutation_guard)/i.test(error.message))
        throw new StaleSocialRead()
      throw error
    }
  }

  async setFriend(id: string, other: string, add: boolean): Promise<boolean> {
    if (!accountId(id) || !accountId(other) || id === other || typeof add !== 'boolean') return false
    return retry(async () => {
      const [mine, theirs, pair] = await this.db.batch([
        this.member(id, false), this.member(other, false), this.db.prepare(pairSql(false)).bind(id, other),
      ])
      const me = mine.results[0] as Member | undefined
      const target = theirs.results[0] as Member | undefined
      if (add && (!me || !target || !account(me).handle || !account(target).handle)) return false
      const tx: Changes = { guards: [this.guardAccount(id, me), this.guardAccount(other, target)], writes: [] }
      const error = this.change(tx, id, other, pairState(pair.results[0]), add ? 'request' : 'forget')
      if (error) return error === 'already_pending' || error === 'already_friends'
      if (tx.writes.length) await this.commit(tx)
      return true
    })
  }

  async social(id: string, raw?: SocialAction, live?: LivePresence): Promise<SocialReply> {
    if (!accountId(id)) throw Error('Invalid account ID')
    const action = parseSocial(raw)
    if (raw !== undefined && !action) return { ok: false, error: 'invalid' }
    const key = action && 'name' in action ? handleKey(action.name) : undefined
    const sending = action?.kind === 'coins' || action?.kind === 'gift'
    const read = this.db.prepare(contacts).bind(id)
    let recipient: string | undefined
    return retry<SocialReply>(async () => {
      const reads = [this.member(id, false, id)]
      if (key) reads.push(this.member(key, true, sending ? id : undefined), this.db.prepare(pairSql(true)).bind(id, key))
      // Successful named mutations always read the final graph in the write batch.
      if (!key || action?.kind === 'owned' || action?.kind === 'invite') reads.push(read)
      const results = await this.db.batch(reads)
      const me = results[0].results[0] as Member | undefined
      const self = me && account(me)
      if (!me || !self?.handle) return { ok: false, error: 'handle_required' }
      const target = key ? results[1].results[0] as Member | undefined : undefined
      // A concurrent rename must never redirect a retried gift or request.
      if (key && (!target || (recipient && target.id !== recipient))) {
        const hidden = action && ['invite', 'owned', 'gift', 'coins', 'remove'].includes(action.kind)
        return { ok: false, error: hidden ? 'not_friends' : 'not_found' }
      }
      if (target?.id === id) return { ok: false, error: 'self' }
      recipient = target?.id
      live?.pulse(id)
      const now = this.now()
      if (!Number.isSafeInteger(now) || now < 0) throw Error('Invalid account clock')
      const mail = mailbox(me, now)
      const extra: Extra = {}
      const tx: Changes = { guards: [this.guardAccount(id, me)], writes: [] }
      if (action && target) {
        const pair = pairState(results[2].results[0])
        const other = target.id
        tx.guards.push(this.guardAccount(other, target))
        switch (action.kind) {
          case 'request': case 'accept': case 'decline': case 'cancel': case 'remove': {
            account(target)
            const error = this.change(tx, id, other, pair, action.kind)
            if (error) return { ok: false, error }
            tx.guards.push(this.guardMail(me))
            break
          }
          case 'owned': case 'invite': case 'gift': case 'coins': {
            if (!pair.mutual) return { ok: false, error: 'not_friends' }
            const receiver = account(target)
            if (action.kind === 'owned') extra.owned = receiver.profile.owned.filter(giftable)
            else if (action.kind === 'invite') {
              const error = live ? live.invite(id, other, action.target, action.code) : 'no_room'
              if (error) return { ok: false, error }
            } else {
              const inbox = mailbox(target, now)
              const error = deliver(mail, inbox, self.handle, target.name!, other, action, now, crypto.randomUUID())
              if (error) return { ok: false, error }
              tx.guards.push(this.guardPair(id, other, pair))
              if (action.kind === 'gift') {
                wallet(self, now)
                wallet(receiver, now)
                const cost = prices[action.item]
                if (receiver.profile.owned.includes(action.item)) return { ok: false, error: 'owned' }
                if (self.profile.coins < cost) return { ok: false, error: 'insufficient' }
                self.profile.coins -= cost
                receiver.profile.owned.push(action.item)
                this.saveAccount(tx, id, self)
                this.saveAccount(tx, other, receiver)
              }
              this.saveMail(tx, me, mail)
              this.saveMail(tx, target, inbox)
            }
            break
          }
        }
      } else if (action?.kind === 'claim' || action?.kind === 'claimAll') {
        const wanted = new Set(action.kind === 'claim' ? [action.id] : action.ids)
        const coins = mail.received.filter(g => g.kind === 'coins' && !g.opened && wanted.has(g.id))
        const count = Math.min(coins.length, DAILY_CLAIMS - mail.claims)
        if (count) {
          wallet(self, now)
          const amount = COIN_GIFT * count
          if (credit(self.profile, amount) !== amount) return { ok: false, error: 'limit_reached' }
          for (const gift of coins.slice(0, count)) gift.opened = true
          mail.claims += count
          trimHistory(mail)
          this.saveAccount(tx, id, self)
          this.saveMail(tx, me, mail)
        }
        extra.claimed = count
      } else if (action?.kind === 'open') {
        const gift = mail.received.find(g => g.id === action.id && g.kind === 'cosmetic')
        if (!gift) return { ok: false, error: 'not_found' }
        if (!gift.opened) {
          gift.opened = true
          trimHistory(mail)
          this.saveMail(tx, me, mail)
        }
      } else if (action?.kind === 'dismiss') live?.dismiss(id, action.id)

      const snapshot = tx.writes.length ? await this.commit(tx, read) : results
      if (action?.kind === 'remove' && target) live?.remove(id, target.id)
      return reply(id, self.revision, mail, snapshot.at(-1)!.results as Edge[], extra, action, live)
    })
  }
}

function reply(id: string, revision: number, mail: Mail, edges: Edge[], extra: Extra,
  action?: SocialAction, live?: LivePresence): SocialReply {
  const names = new Map<string, string>()
  const friends = new Set<string>()
  const incoming: string[] = []
  const outgoing: string[] = []
  const sent = new Set(mail.targets)
  const cards = []
  if (action?.kind === 'owners') extra.owners = []
  for (const row of edges) {
    const { name } = row
    if (!accountId(row.id) || row.id === id || names.has(row.id) || !name ||
        parseHandle(name) !== name || handleKey(name) !== row.key)
      throw Error('Invalid social graph')
    names.set(row.id, name)
    if (row.kind === 'friend') {
      const record = account(row)
      friends.add(row.id)
      if (action?.kind === 'owners' && record.profile.owned.includes(action.item)) extra.owners!.push(name)
      cards.push({
        name, stars: record.ranked.stars, status: live?.status(row.id) ?? 'offline', dailySent: sent.has(row.id),
      })
    } else if (row.kind === 'incoming') incoming.push(name)
    else outgoing.push(name)
  }
  if (friends.size + outgoing.length > SOCIAL_LIMIT) throw Error('Invalid social graph')
  const handle = (friend: string) => names.get(friend)
  if (action?.kind === 'join') {
    const invite = live?.resolve(id, action.id, friends, handle)
    if (!invite) return { ok: false, error: 'expired' }
    extra.invite = invite
  }
  extra.owners?.sort()
  return {
    ok: true, ...extra,
    state: {
      revision, friends: cards, incoming: incoming.sort(), outgoing: outgoing.sort(),
      sent: mail.sent, received: mail.received,
      giftsLeft: DAILY_GIFTS - mail.paid, claimsLeft: DAILY_CLAIMS - mail.claims,
      invites: live?.inbox(id, friends, handle) ?? [], destination: live?.destination(id) ?? null,
    },
  }
}
