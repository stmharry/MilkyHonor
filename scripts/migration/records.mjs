import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { parseAccount } from '../../server/account-rules.ts'
import { parseConsent, parseMailbox } from '../../server/social-rules.ts'
import { validFishMp3 } from '../../server/fish-mp3.ts'
import { validUser } from '../../src/account-types.ts'
import { isSavedMatch } from '../../src/broadcast/history-valid.ts'
import { MAX_PACKETS, PACKET_BYTES, SAMPLES_PER_PACKET, validOpusPacket } from '../../src/broadcast/live-packet.ts'
import { utcDay } from '../../src/career.ts'
import { handleKey } from '../../src/handle.ts'
import { MAX_BYTES } from '../../src/meta/profile.ts'
import { check, hash } from './backup.mjs'

const json = bytes => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
const sessionPath = 'accounts/sessions/sessions.bin'
const historyPath = '.local/share/milky-honor/matches.json'

// Like server/sessions.ts, authenticate the complete envelope before parsing.
// Never silently turn a bad MAC, invalid identity or malformed row into logout.
function sessions(bytes, secret, at, report) {
  if (!bytes) return []
  check(secret?.trim() && bytes.length >= 32 && bytes.length <= 8 * 1024 ** 2, 'Signed sessions require AUTH_SESSION_SECRET')
  const body = bytes.subarray(32)
  const mac = createHmac('sha256', secret.trim()).update('session-v1:store:').update(body).digest()
  check(timingSafeEqual(mac, bytes.subarray(0, 32)), 'Session authentication failed')
  const entries = json(body)
  check(Array.isArray(entries) && entries.length <= 4096, 'Invalid session store')
  const seen = new Set()
  const rows = []
  for (const entry of entries) {
    const { key, expires, user } = entry
    check(Object.keys(entry).length === 3 && typeof key === 'string' && /^[a-f0-9]{64}$/.test(key) &&
      !seen.has(key) && Number.isSafeInteger(expires) && expires >= 0 &&
      expires <= at + 30 * 86_400_000 && validUser(user), 'Invalid session record')
    seen.add(key)
    if (expires > at) rows.push({ key, expires, data: JSON.stringify(user) })
    else report.expiredSessions++
  }
  return rows
}

// MHO1 binds its trailing checksum to the original speech key. Only a hash of
// that key is on disk. Check framing here and retain the whole record so the
// normal key-aware cache reader can authenticate it before playback.
function opus(bytes) {
  if (bytes.length < 40 || bytes.readUInt32BE() !== 0x4d484f31 ||
      bytes.readUInt16BE(4) >= SAMPLES_PER_PACKET) return false
  const count = bytes.readUInt16BE(6)
  if (!count || count > MAX_PACKETS || bytes.length !== 40 + count * PACKET_BYTES) return false
  for (let i = 8; i < bytes.length - 32; i += PACKET_BYTES)
    if (!validOpusPacket(bytes.subarray(i, i + PACKET_BYTES))) return false
  return true
}

// Normalized rows and objects are hashed in a stable order. Gift revisions
// belong to D1, so the source digest covers their validated contents only.
export function fingerprint(rows, objects) {
  const digest = createHash('sha256')
  for (const [table, entries] of Object.entries(rows)) {
    const hashes = entries.map(row => hash(JSON.stringify(table === 'gifts' ? [row.account_id, row.data] : row)))
    digest.update(JSON.stringify([table, hashes.sort()]))
  }
  for (const key of [...objects.keys()].sort()) digest.update(JSON.stringify([key, hash(objects.get(key))]))
  return digest.digest('hex')
}

export function project({ summary, files }, secret) {
  const { createdAt: at } = summary
  const report = {
    ...summary, coins: 0, stars: 0, profileStars: 0, mmr: 0, activeRanked: 0,
    claims: 0, expiredSessions: 0, giftPaid: 0, giftClaims: 0, giftTargets: 0, giftSent: 0,
    giftReceived: 0, unopenedCoins: 0, retiredContacts: 0, clips: 0,
  }
  const rows = {
    accounts: [], handles: [], sessions: sessions(files.get(sessionPath), secret, at, report),
    friend_requests: [], friends: [], gifts: [], settlements: [], matches: [],
  }
  const objects = new Map()
  const accounts = new Set(), handles = new Set(), consent = new Map(), matches = new Set()
  const sent = new Set(), received = new Set()
  for (const [name, bytes] of files) {
    const record = /^accounts\/(?:(friends|gifts)\/)?([a-f0-9]{24})\.json$/.exec(name)
    if (record) {
      const [, sub, id] = record
      check(bytes.length <= (sub === 'friends' ? 4096 : sub === 'gifts' ? 1024 ** 2 : MAX_BYTES))
      const raw = json(bytes)
      if (sub === 'friends') {
        consent.set(id, new Set(parseConsent(raw, id)))
      } else if (sub === 'gifts') {
        const mail = parseMailbox(raw, id, at)
        check(mail.day === utcDay(at) && raw.targets.length <= 4096, 'Invalid UTC gift limits')
        report.giftPaid += mail.paid
        report.giftClaims += mail.claims
        report.giftTargets += mail.targets.length
        report.giftSent += mail.sent.length
        report.giftReceived += mail.received.length
        const coins = mail.received.filter(g => !g.opened && g.kind === 'coins').length
        check(coins <= 4096 && mail.received.filter(g => g.opened).length <= 40, 'Invalid gift history')
        report.unopenedCoins += coins
        for (const [list, index] of [[mail.sent, sent], [mail.received, received]]) {
          for (const gift of list) {
            check(!index.has(gift.id), 'Duplicate gift')
            index.add(gift.id)
          }
        }
        rows.gifts.push({ account_id: id, data: JSON.stringify(mail) })
      } else {
        const account = parseAccount(raw)
        const { profile, ranked, revision, handle, claims, results } = account
        const data = JSON.stringify(account)
        check(Buffer.byteLength(data) <= MAX_BYTES && new Set(claims).size === claims.length &&
          new Set(results).size === results.length, 'Invalid account ledger')
        accounts.add(id)
        rows.accounts.push({ id, data, revision })
        report.coins += profile.coins
        report.stars += ranked.stars
        report.profileStars += profile.stars
        report.mmr += ranked.mmr
        report.claims += claims.length
        if (ranked.activeMatchCode) report.activeRanked++
        if (handle) {
          const key = handleKey(handle)
          check(!handles.has(key), 'Duplicate normalized handle')
          handles.add(key)
          rows.handles.push({ key, account_id: id, name: handle })
        }
        for (const match_id of results) rows.settlements.push({ account_id: id, match_id })
      }
    } else if (name === historyPath) {
      const history = json(bytes)
      check(history?.version === 1 && Object.keys(history).length === 2 &&
        Array.isArray(history.matches) && history.matches.length <= 200, 'Invalid history')
      for (const match of history.matches) {
        check(isSavedMatch(match) && !matches.has(match.id), 'Invalid or duplicate match')
        matches.add(match.id)
        const data = JSON.stringify(match)
        rows.matches.push({ id: match.id, ended_at: match.endedAt, data })
        objects.set('matches/' + match.id + '.json', Buffer.from(data))
      }
    } else if (summary.tts && /^tts\/[a-f0-9]{64}\.(mp3|opus)$/.test(name)) {
      check(bytes.length <= 512 * 1024 && (name.endsWith('.mp3') ? validFishMp3(bytes) : opus(bytes)), 'Invalid TTS clip')
      objects.set(name, bytes)
      report.clips++
    } else check(name === sessionPath, 'Unexpected source path')
  }
  check(accounts.size && rows.gifts.every(row => accounts.has(row.account_id)), 'Missing account or orphan mailbox')
  for (const [id, peers] of consent) {
    check(accounts.has(id), 'Orphan friend list')
    for (const other of peers) {
      // Legacy files can retain a one-sided request to a retired ID.
      if (!accounts.has(other)) report.retiredContacts++
      if (!consent.get(other)?.has(id)) rows.friend_requests.push({ sender: id, recipient: other })
      else if (id < other) rows.friends.push({ a: id, b: other })
    }
  }
  for (const [table, entries] of Object.entries(rows)) report[table] = entries.length
  report.recordsSha256 = fingerprint(rows, objects)
  return { rows, objects, report, sessionStore: files.has(sessionPath) }
}
