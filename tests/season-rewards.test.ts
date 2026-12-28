import assert from 'node:assert/strict'
import test from 'node:test'
import { tr } from '../src/i18n.ts'
import { lookNames } from '../src/meta/cosmetics.ts'
import { rewardIds } from '../src/meta/entitlements.ts'
import { rewardHint, seasonRewards } from '../src/meta/season-rewards.ts'
import type { Ranked } from '../src/progression.ts'

const season: Ranked = {
  season: 1,
  stars: 4,
  peakStars: 8,
  protection: 0,
  wins: 1,
  losses: 4,
  streak: 0,
  mmr: 1000,
  mvps: 0,
  cooldownUntil: 0,
}
const online = { matches: 13, wins: 7 }

test('Wardrobe hints use the S1 peak and count all online wins toward the signature', () => {
  const hint = (id: (typeof rewardIds)[number]) => rewardHint(id, 'en', season, online)
  assert.match(hint('firstLight'), /online match.*1\/1/)
  assert.match(hint('silverMist'), /S1 Silver.*5\/5★/)
  assert.match(hint('seasonGlory'), /Free unlock.*S1 Gold.*8\/10★/)
  assert.match(hint('pondSovereign'), /S1 Platinum.*8\/15★ or 7\/10 online wins/)
  assert.match(rewardHint('pondSovereign', 'en', undefined, { matches: 24, wins: 20 }), /0\/15★ or 10\/10/)
  for (const id of ['classic', 'mint', 'starGate', 'starCourier'] as const)
    assert.equal(rewardHint(id, 'en', season, online), '')
})

test('the strip reflects grants even when the displayed progress is ahead or behind', () => {
  const pending = seasonRewards('en', season, online, ['classic', 'firstLight'])
  assert.match(pending, /data-reward="firstLight" data-earned="true"/)
  assert.match(pending, /data-reward="silverMist" data-earned="false"/)
  assert.match(pending, /Claimed 1\/4/)
  const granted = seasonRewards('en', undefined, undefined, rewardIds)
  assert.equal(granted.match(/data-earned="true"/g)?.length, 4)
  assert.match(granted, /Claimed 4\/4/)
})

for (const [lang, title, locked, gold, wins] of [
  ['tw', '賽季獎勵', '未解鎖', '黃金', '線上 0/10 勝'],
  ['en', 'Season Rewards', 'Locked', 'Gold', '0/10 online wins'],
  ['cn', '赛季奖励', '未解锁', '黄金', '在线 0/10 胜'],
] as const) {
  test(lang + ' guest rewards show localized names and requirements without practice credit', () => {
    const strip = seasonRewards(lang, undefined, undefined, [])
    assert.ok(strip.includes('data-season-rewards') && strip.includes(title))
    assert.equal(strip.match(/data-earned="false"/g)?.length, 4)
    assert.ok(strip.includes(locked) && strip.includes(gold) && strip.includes(wins))
    assert.match(strip, /0\/1\b/)
    assert.match(strip, /0\/5★/)
    assert.match(strip, /0\/10★/)
    assert.match(strip, /0\/15★/)
    for (const id of rewardIds) assert.ok(strip.includes(tr(lang, lookNames[id])))
    assert.ok(rewardHint('pondSovereign', lang).includes(wins))
  })
}
