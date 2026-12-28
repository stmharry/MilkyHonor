import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import { tr } from '../src/i18n.ts'
import { lookNames, outfits, slotNames, type Cosmetic, type LookTab } from '../src/meta/cosmetics.ts'
import { cosmeticIcon, pin, tint } from '../src/meta/graphics.ts'
import type { Profile } from '../src/meta/profile.ts'
import { lookItems, sameLook, signatureOf } from '../src/sim/looks.ts'
import { HERO_IDS, RECALLS, SIGNATURES, type HeroId, type Lang, type Look } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { quickLook }: typeof import('../src/ui/quick-look.ts') = require('../src/ui/quick-look.ts')
delete require.extensions['.css']

test('each signature, recall and milestone coating has its own inline artwork', () => {
  const ids = [...Object.values(SIGNATURES), ...RECALLS.filter((id) => id !== 'classic')]
  const art = ids.map(cosmeticIcon)
  assert.equal(new Set(art).size, ids.length)
  for (const svg of art) {
    assert.match(svg, /^<svg [^>]*aria-hidden="true".*<path /)
    assert.doesNotMatch(svg, /undefined|NaN|\bid=|href=/)
  }
  assert.notEqual(cosmeticIcon('firstLight'), cosmeticIcon('silverMist'))
  for (const skin of ['firstLight', 'silverMist'] as const) {
    assert.equal(cosmeticIcon(skin), tint(skin))
    assert.match(tint(skin), /data:image\/svg\+xml/)
  }
  assert.equal(cosmeticIcon('classic'), tint('classic'))
  assert.equal(cosmeticIcon('shades'), pin('shades'))
  assert.equal(cosmeticIcon('none'), pin('none'))
})

// Only the native dialog boundary is stubbed. Use the actual tab buttons and
// selection callbacks so no second implementation of the inventory rules is needed.
class Control {
  dataset: Record<string, string> = {}
  innerHTML = ''
  disabled = false
  focused = false
  attrs = new Map<string, string>()
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value)
  }
  focus() {
    this.focused = true
  }
  scrollIntoView() {}
  onclick() {}
  click() {
    if (!this.disabled) this.onclick()
  }
  onkeydown(_event: { key: string; preventDefault(): void }) {}
}

function open(t: TestContext, hero: HeroId, lang: Lang, owned: Cosmetic[], initial: Look = {}) {
  const save = { owned: ['classic' as const, ...owned] }
  const equip = t.mock.fn((_id: HeroId, _look: Look) => true)
  const profile = { save, loadout: () => initial, equip } as unknown as Profile
  const apply = new Control(),
    summary = new Control()
  const items = new Map<string, Control>(),
    tabs = new Map<string, Control>()
  const shelf = Object.assign(new Control(), {
    classList: { toggle() {} },
    append(node: Control) {
      if (node.dataset.lookItem) items.set(node.dataset.lookItem, node)
    },
    replaceChildren() {
      items.clear()
    },
    querySelector: () => [...items.values()].find((item) => item.attrs.get('aria-pressed') === 'true'),
  })
  const dialog = {
    open: false,
    innerHTML: '',
    dataset: {},
    classList: { add() {} },
    addEventListener() {},
    setAttribute() {},
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    querySelector: (s: string) =>
      s === '.quick-pieces' ? shelf : s === '.quick-current' ? summary : apply,
    querySelectorAll() {
      for (const [, slot] of this.innerHTML.matchAll(/data-look-slot="(\w+)"/g)) {
        const tab = new Control()
        tab.dataset.lookSlot = slot
        tabs.set(slot, tab)
      }
      return [...tabs.values()]
    },
  }
  Object.assign(globalThis, {
    document: {
      body: { append() {} },
      createElement: (tag: string) => (tag === 'dialog' ? dialog : new Control()),
    },
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
  })
  quickLook(hero, lang, profile)
  function choose(tab: LookTab) {
    tabs.get(tab)!.click()
    assert.equal(shelf.attrs.get('aria-label'), tr(lang, slotNames[tab]))
    return [...items.keys()]
  }
  return { choose, tabs, items, apply, summary, dialog, save, equip }
}

test('the drawer filters by hero and ownership in each language, retaining the free recall', (t) => {
  for (const lang of ['tw', 'en', 'cn'] as const) {
    for (const hero of HERO_IDS) {
      const view = open(t, hero, lang, [...Object.values(SIGNATURES), 'goldenLotus'])
      const signature = signatureOf(hero)
      if (signature) {
        assert.deepEqual(view.choose('signature'), ['none', signature])
        assert.ok(view.items.get(signature)!.innerHTML.includes(tr(lang, lookNames[signature])))
      } else assert.ok(!view.tabs.has('signature'))
      assert.deepEqual(view.choose('recall'), ['classic', 'goldenLotus'])
      assert.equal(view.items.get('classic')!.attrs.get('aria-pressed'), 'true')
      assert.ok(view.items.get('goldenLotus')!.innerHTML.includes(tr(lang, lookNames.goldenLotus)))
      view.dialog.close()
      assert.equal(view.equip.mock.callCount(), 0)
    }
  }
  const guest = open(t, 'frog', 'tw', ['starCourier'])
  assert.deepEqual(guest.choose('skin'), ['classic'])
  assert.deepEqual(guest.choose('signature'), ['none'])
  assert.deepEqual(guest.choose('recall'), ['classic'])
})

test('keyboard switching, presets and slot changes keep both effects pending until Equip', (t) => {
  const set = outfits[0]
  const view = open(t, 'frog', 'en', [...lookItems(set.look), 'pondSovereign', 'seasonGlory', 'silverMist'])
  const { tabs, items, choose, equip } = view
  tabs.get('skin')!.onkeydown({ key: 'ArrowRight', preventDefault() {} })
  assert.ok(tabs.get('signature')!.focused)
  items.get('pondSovereign')!.click()
  choose('recall')
  items.get('seasonGlory')!.click()
  assert.deepEqual(choose('presets'), [set.id])
  items.get(set.id)!.click()
  assert.equal(items.get(set.id)!.attrs.get('aria-pressed'), 'true')
  choose('skin')
  items.get('silverMist')!.click()
  choose('face')
  items.get('none')!.click()
  assert.equal(equip.mock.callCount(), 0)
  assert.match(view.summary.attrs.get('aria-label')!, /Pond Sovereign/)
  assert.match(view.summary.attrs.get('aria-label')!, /Season 1 Glory/)
  view.apply.click()
  assert.equal(equip.mock.callCount(), 1)
  const [id, look] = equip.mock.calls[0].arguments
  assert.equal(id, 'frog')
  assert.ok(
    sameLook(look, {
      ...set.look,
      face: undefined,
      skin: 'silverMist',
      signature: 'pondSovereign',
      recall: 'seasonGlory',
    }),
  )
  assert.equal(view.dialog.open, false)
})

test('inventory changes cannot spend coins, and clearing effects keeps the coating and accessories', (t) => {
  const initial: Look = { skin: 'mint', head: 'crown', signature: 'frostByte', recall: 'starGate' }
  const view = open(t, 'mai', 'cn', [...lookItems(initial), 'neonVortex'], initial)
  view.choose('recall')
  view.items.get('neonVortex')!.click()
  view.save.owned = ['classic', 'mint', 'crown']
  view.apply.click()
  assert.equal(view.equip.mock.callCount(), 0)
  assert.equal(view.dialog.open, true)
  assert.deepEqual(view.choose('recall'), ['classic'])
  view.items.get('classic')!.click()
  view.choose('signature')
  view.items.get('none')!.click()
  view.apply.click()
  assert.equal(view.equip.mock.callCount(), 1)
  assert.ok(sameLook(view.equip.mock.calls[0].arguments[1], { skin: 'mint', head: 'crown' }))
})
