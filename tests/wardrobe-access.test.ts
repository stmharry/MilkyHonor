import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { AccountState } from '../src/account-types.ts'
import { account } from '../src/meta/account.ts'
import { prices, isReward, type Cosmetic } from '../src/meta/cosmetics.ts'
import { Panels } from '../src/meta/panels.ts'
import { Profile, type Receipt } from '../src/meta/profile.ts'
import type { RankedChange } from '../src/progression.ts'
import type { Frame, HeroId, Lang, Look } from '../src/sim/types.ts'
import { LOOK_SLOTS, SIGNATURES } from '../src/sim/types.ts'

function profile() {
  return new Profile({ getItem: () => null, setItem() {} })
}

function session(t: TestContext, signedIn = false) {
  const listeners = new Set<(state: AccountState) => void>()
  const state: AccountState = {
    enabled: true,
    user: signedIn ? { id: 'a'.repeat(24), name: 'Player', picture: '' } : null,
    phase: signedIn ? 'synced' : 'guest',
    updatedAt: 0,
  }
  const api = {
    state,
    signIn: t.mock.fn(),
    claimAndSignIn: t.mock.fn(),
    unlock: t.mock.fn(async (_hero: HeroId, _look: Look) => false),
    ranked: { stars: 13, protection: 85 },
    lastRanked: undefined as RankedChange | undefined,
    subscribe(fn: (state: AccountState) => void) {
      listeners.add(fn)
      fn(state)
      return () => listeners.delete(fn)
    },
  }
  for (const key of Object.keys(api) as (keyof typeof api)[]) {
    const original = Object.getOwnPropertyDescriptor(account, key)
    Object.defineProperty(account, key, { configurable: true, get: () => api[key] })
    t.after(() => {
      if (original) Object.defineProperty(account, key, original)
      else Reflect.deleteProperty(account, key)
    })
  }
  return { api, listeners, notify: () => listeners.forEach((fn) => fn(state)) }
}

function panel(p: Profile, tab: 'wardrobe' | 'result' | 'rank', lang: Lang, receipt?: Receipt, hero: HeroId = 'frog') {
  const dialog = {
    innerHTML: '',
    open: false,
    addEventListener() {},
    setAttribute() {},
    remove() {},
    querySelector: () => null,
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
    onclick(_event: unknown) {},
  }
  const host = { ownerDocument: { createElement: () => dialog }, append() {} } as unknown as HTMLElement
  let preview: Look = {}
  const gifts: Cosmetic[] = []
  const view = new Panels(
    host,
    p,
    () => lang,
    () => '',
    (_, look) => {
      preview = look
    },
    tab,
    hero,
    () => {},
    receipt,
    () => {},
    'classic',
    undefined,
    undefined,
    false,
    (item) => gifts.push(item),
  )
  view.mount()
  return {
    gifts,
    get html() {
      return dialog.innerHTML
    },
    get preview() {
      return preview
    },
    dispose: () => view.dispose(),
    click(selector: string) {
      const button = dialog.innerHTML.match(/<button\b[^>]*>/g)?.find((b) => b.includes(selector))
      assert.ok(button, selector)
      assert.doesNotMatch(button, / disabled/)
      const act = button.match(/data-act="(\d+)"/)?.[1]
      assert.ok(act)
      dialog.onclick({ target: { closest: () => ({ dataset: { act } }) } })
    },
  }
}

function result(p: Profile, won: boolean) {
  const score = { kills: 0, deaths: 0, assists: 0, damage: 0, taken: 0, earned: 0, towers: 0, healed: 0 }
  const frame = {
    mode: 'classic',
    time: 120,
    kills: [0, 0],
    winner: won ? 0 : 1,
    roster: [0, 1].map((team) => ({ id: team + 1, kind: 'hero', hero: 'frog', team, score })),
  } as unknown as Frame
  return p.finish(frame, 1, false)!
}

test('Wardrobe offers exactly the previewed giftable pieces, including each hero signature', (t) => {
  const { api } = session(t, true)
  const p = profile()
  const offered: Cosmetic[] = []
  for (const hero of Object.keys(SIGNATURES) as HeroId[]) {
    const view = panel(p, 'wardrobe', 'en', undefined, hero)
    for (const slot of LOOK_SLOTS) {
      if (hero !== 'frog' && slot !== 'signature') continue
      view.click(`data-look-slot="${slot}"`)
      const items = [...view.html.matchAll(/data-look-item="([^"]+)"/g)]
      for (const [, item] of items) {
        view.click(`data-look-item="${item}"`)
        if (item === 'none' || !prices[item as Cosmetic] || isReward(item as Cosmetic)) {
          assert.doesNotMatch(view.html, /data-look-gift=/)
          continue
        }
        assert.equal(view.preview[slot], item)
        view.click(`data-look-gift="${item}"`)
        assert.equal(view.gifts.at(-1), item)
      }
    }
    view.click('data-look-slot="presets"')
    assert.doesNotMatch(view.html, /data-look-gift=/)
    offered.push(...view.gifts)
    view.dispose()
  }
  const expected = (Object.keys(prices) as Cosmetic[]).filter((item) => prices[item] > 0 && !isReward(item))
  assert.deepEqual(offered.sort(), expected.sort())
  assert.equal(api.unlock.mock.callCount(), 0)
  assert.equal(p.save.coins, 180)
})

test('guests can try on unaffordable sets, sign in for locked items and equip owned ones locally', (t) => {
  const { api } = session(t)
  const p = profile()
  assert.ok(p.equip('dog', { skin: 'roast' }))
  for (const lang of ['tw', 'en', 'cn'] as const) {
    const view = panel(p, 'wardrobe', lang)
    view.click('data-look-slot="presets"')
    view.click('data-look-item="tycoon"')
    assert.equal(view.preview.skin, 'gold')
    assert.equal(view.preview.head, 'crown')
    assert.ok(view.html.includes({ tw: '跨裝置保存', en: 'Unlock & sync looks', cn: '跨设备保存' }[lang]))
    view.click('data-look-login')
    assert.equal(p.loadout('frog').skin, 'classic')
    view.dispose()
  }
  const view = panel(p, 'wardrobe', 'en')
  view.click('data-look-item="roast"')
  view.click('data-look-apply')
  assert.equal(p.loadout('frog').skin, 'roast')
  assert.equal(api.signIn.mock.callCount(), 3)
  assert.equal(api.unlock.mock.callCount(), 0)
  view.dispose()
})

test('paid equip waits for authority, can retry and never spends locally on failure', async (t) => {
  const { api } = session(t, true)
  const p = profile()
  const view = panel(p, 'wardrobe', 'en')
  view.click('data-look-item="roast"')
  view.click('data-look-apply')
  assert.match(view.html, /data-look-apply[^>]* disabled/)
  await Promise.resolve()
  assert.deepEqual(api.unlock.mock.calls[0].arguments, ['frog', { skin: 'roast' }])
  assert.equal(p.save.coins, 180)
  assert.equal(p.loadout('frog').skin, 'classic')
  assert.match(view.html, /Retry unlock/)
  api.unlock.mock.mockImplementation(async (hero, look) => {
    const remote = profile()
    return remote.equip(hero, look) && p.acceptCloud(remote.save)
  })
  view.click('data-look-apply')
  await Promise.resolve()
  assert.equal(api.unlock.mock.callCount(), 2)
  assert.equal(p.save.coins, 0)
  assert.match(view.html, /Equipped/)
  view.dispose()
})

test('local-only hosts keep paid equip and ordinary coin rewards', (t) => {
  const { api } = session(t)
  api.state.enabled = false
  const p = profile()
  const view = panel(p, 'wardrobe', 'en')
  view.click('data-look-item="roast"')
  view.click('data-look-apply')
  assert.equal(p.save.coins, 0)
  assert.equal(api.unlock.mock.callCount(), 0)
  view.dispose()
  const report = panel(p, 'result', 'en', result(p, true))
  assert.doesNotMatch(report.html, /data-claim-reward/)
  assert.match(report.html, /\+100/)
  report.dispose()
})

test('guest offers distinguish match and welcome coins and never show a collected reward in history', (t) => {
  const { api } = session(t)
  const p = profile()
  for (const lang of ['tw', 'en', 'cn'] as const) {
    const won = lang !== 'en'
    const view = panel(p, 'result', lang, result(p, won))
    assert.ok(
      view.html.includes({ tw: 'Google 登入領取', en: 'Claim with Google', cn: 'Google 登录领取' }[lang]),
    )
    assert.equal(view.html.match(/class="coin"/g)?.length, 1)
    assert.match(view.html, won ? /\+100/ : /\+50/)
    assert.match(view.html, /\+300/)
    view.click('data-claim-reward')
    view.dispose()
  }
  assert.equal(api.claimAndSignIn.mock.callCount(), 3)
  assert.equal(api.signIn.mock.callCount(), 0)
  const history = panel(p, 'rank', 'en')
  assert.doesNotMatch(history.html, /class="coin"/)
  history.dispose()
})

test('online report waits for its own settlement and releases the subscription on close', (t) => {
  const { api, notify, listeners } = session(t, true)
  const p = profile()
  const previous = { id: 'previous', delta: -1, protected: false, bonus: 0, afk: true }
  api.lastRanked = previous
  const receipt = { ...result(p, true), onlineId: 'current', onlineChange: previous }
  const view = panel(p, 'result', 'en', receipt)
  assert.match(view.html, /Rank update pending/)
  assert.doesNotMatch(view.html, /AFK|Gold 3|Bronze|data-claim-reward/)
  api.lastRanked = { id: 'current', delta: 1, protected: false, bonus: 35, afk: false }
  notify()
  assert.match(view.html, /Gold 3/)
  assert.match(view.html, /\+1<svg/)
  assert.match(view.html, /Star protection 85\/100/)
  assert.match(view.html, /\+35/)
  view.dispose()
  assert.equal(listeners.size, 0)
  api.lastRanked = { ...previous, id: 'current' }
  const loss = { ...result(p, false), onlineId: 'current' }
  const afk = panel(p, 'result', 'en', loss)
  assert.match(afk.html, /AFK/)
  assert.match(afk.html, /-1<svg/)
  afk.dispose()
  api.lastRanked = { id: 'current', delta: 0, protected: true, bonus: 0, afk: false }
  const shield = panel(p, 'result', 'en', loss)
  assert.match(shield.html, /Protected/)
  assert.doesNotMatch(shield.html, /AFK/)
  shield.dispose()
})
