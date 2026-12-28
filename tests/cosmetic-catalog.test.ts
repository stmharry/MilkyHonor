import assert from 'node:assert/strict'
import test from 'node:test'
import {
  isPremium,
  isReward,
  lookNames,
  outfits,
  owns,
  prices,
  randomLook,
  rarity,
  rarityNames,
  setPiece,
} from '../src/meta/cosmetics.ts'
import { copyLook, lookItems, sameLook, signatureOf, slotOf, validLook } from '../src/sim/looks.ts'
import { ACCESSORIES, HERO_IDS, RECALLS, SIGNATURES, SKINS, SLOT_ITEMS, SLOTS } from '../src/sim/types.ts'

test('every fitting has a single slot, three names and a priced rarity', () => {
  assert.equal(new Set(SKINS).size, 17)
  assert.equal(new Set(ACCESSORIES).size, 18)
  for (const slot of SLOTS) {
    assert.equal(SLOT_ITEMS[slot].length, 6)
    for (const id of SLOT_ITEMS[slot]) assert.equal(slotOf(id), slot)
  }
  assert.equal(prices.classic, 0)
  const special = new Set(['gold', 'porcelain', 'cow', 'cyber', 'starlight', 'ink'])
  for (const id of SKINS.slice(1)) {
    if (isReward(id)) continue
    const [min, max] = special.has(id) ? [420, 680] : [180, 320]
    assert.ok(prices[id] >= min && prices[id] <= max, id)
  }
  const catalog = [...SKINS, ...ACCESSORIES, ...Object.values(SIGNATURES), ...RECALLS.slice(1)]
  assert.equal(new Set(catalog).size, 45)
  assert.equal(catalog.filter(isPremium).length, 12)
  assert.equal(catalog.filter(isReward).length, 4)
  for (const id of catalog) {
    assert.equal(lookNames[id].filter(Boolean).length, 3)
    assert.ok(Object.hasOwn(rarityNames, rarity[id]))
    if (id === 'classic' || isReward(id)) assert.equal(prices[id], 0)
    else assert.ok(Number.isInteger(prices[id]) && prices[id] > 0)
  }
})

test('a signature is bound to just one hero and a recall fits the entire roster', () => {
  assert.equal(Object.keys(SIGNATURES).length, 6)
  assert.equal(RECALLS.length, 5)
  for (const hero of HERO_IDS) {
    for (const signature of Object.values(SIGNATURES)) {
      const fits = signatureOf(hero) === signature
      assert.equal(validLook({ hero, signature }), fits)
      assert.equal(validLook({ signature }, hero), fits)
      assert.equal(rarity[signature], 'legendary')
      assert.equal(prices[signature], signature === 'pondSovereign' ? 0 : 1200)
    }
    for (const recall of RECALLS) {
      const look = { ...outfits[0].look, signature: signatureOf(hero), recall }
      assert.ok(validLook(look, hero))
      assert.ok(sameLook(look, copyLook(look)))
      assert.ok(sameLook(look, setPiece(setPiece(look, 'recall', 'none'), 'recall', recall)))
      assert.equal(lookItems(look).includes(recall), recall !== 'classic')
    }
  }
  assert.ok(sameLook({}, { recall: 'classic' }))
  for (const forged of [
    { recall: 'gold' }, { signature: 'classic' }, { signature: 'moonPhantom', hero: 'frog' },
    Object.create({ recall: 'seasonGlory' }), Object.create({ signature: 'starCourier' }),
  ]) assert.ok(!validLook(forged))
})

test('the six presets cover every accessory and can be edited one slot at a time', () => {
  assert.deepEqual(
    outfits.map((set) => lookItems(set.look).join(' ')),
    [
      'gold crown shades chain',
      'sky shower pacifier wings',
      'porcelain sprout monocle frame',
      'roast chef straw bowtie',
      'cyber boba pixel cape',
      'ink exam bandage sticker',
    ],
  )
  for (const { look } of outfits) {
    assert.ok(validLook(look))
    const removed = setPiece(look, 'face', 'none')
    assert.equal(removed.face, undefined)
    assert.equal(removed.head, look.head)
    assert.equal(removed.back, look.back)
    assert.ok(sameLook(look, setPiece(removed, 'face', look.face!)))
    assert.deepEqual(setPiece(removed, 'face', 'crown'), removed)
  }
})

test('random looks respect ownership with missing slots, including a fresh profile', () => {
  assert.deepEqual(randomLook(['classic']), { skin: 'classic' })
  const owned = ['classic', 'berry', 'boba', 'exam', 'cape'] as const
  for (let i = 0; i < 48; i++) {
    const pick = randomLook(owned)
    assert.ok(owns(owned, pick))
    assert.equal(pick.face, undefined)
    assert.equal(pick.back, 'cape')
    assert.ok(pick.head)
    const all = randomLook()
    assert.ok(validLook(all))
    assert.equal(lookItems(all).length, 4)
  }
})
