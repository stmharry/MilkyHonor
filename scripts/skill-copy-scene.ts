// Browser-only fixture for the actual dialog, in-game skill panel, combat
// controls and death recap. Bundled by skill-copy.mjs, never by the client.
import { prefs } from '../src/prefs.ts'
import { tr } from '../src/i18n.ts'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS, type HeroId, type Lang } from '../src/sim/types.ts'
import { skills as promptSkills } from '../src/ui/dialog.ts'
import { skills as inGame } from '../src/ui/hud/panels.ts'
import { Clarity } from '../src/ui/hud/clarity.ts'
import { Deck } from '../src/ui/control/deck.ts'
import { commands } from '../src/ui/control/input.ts'
import type { Bridge } from '../src/bridge.ts'
import { Game } from '../src/sim/game.ts'

const host = document.querySelector<HTMLElement>('#match')!
document.querySelector<HTMLElement>('#loading')!.hidden = true
const game = new Game({ mode: 'duel', players: [] })
const frame = game.view(0)
const [me, other] = frame.roster
const bridge = {
  mode: 'duel',
  lang: 'tw',
  online: false,
  me: () => me,
  blocked: () => false,
  portrait: (id: HeroId) => './portraits/' + id + '.webp',
} as Bridge
const deck = new Deck(host, commands('duel'))
const root = document.createElement('div')
root.className = 'mh-root mh-duel'
root.innerHTML =
  '<div class="mh-shade"><section class="mh-dialog"><header><h2>Skills</h2></header><div class="mh-content"></div></section></div>'
host.append(root)
const shade = root.querySelector<HTMLElement>('.mh-shade')!
const panel = root.querySelector<HTMLElement>('.mh-content')!
const clarity = new Clarity(root, bridge)
let stamp = 0
function check(id: HeroId, lang: Lang, show?: string) {
  const errors: string[] = []
  function issue(reason: string) {
    errors.push(id + ' ' + lang + ' ' + reason)
  }
  function width(name: string, el: HTMLElement) {
    if (!el.clientWidth || el.scrollWidth > el.clientWidth + 1)
      issue(name + ' ' + el.clientWidth + '/' + el.scrollWidth)
  }
  function rightAligned(name: string, row: HTMLElement) {
    const tag = row.querySelector('small')!
    const edge = row.querySelector('div')!.getBoundingClientRect().right
    if (Math.abs(tag.getBoundingClientRect().right - edge) > 1) issue(name + ' cooldown edge')
    if (getComputedStyle(tag).fontVariantNumeric !== 'tabular-nums') issue(name + ' proportional cooldown')
  }
  function measure(name: string, el: HTMLElement, box: HTMLElement, text: string) {
    const range = new Range()
    if (!el.firstChild || el.firstChild.textContent?.trim() !== text) {
      issue(name + ' missing ' + text)
      return
    }
    range.selectNodeContents(el.firstChild)
    const rects = Array.from(range.getClientRects())
    const bounds = box.getBoundingClientRect()
    if (
      !rects.length ||
      !bounds.width ||
      rects.some(
        (r) =>
          r.x < bounds.left - 1 ||
          r.right > bounds.right + 1 ||
          r.top < bounds.top - 2 ||
          r.bottom > bounds.bottom + 2,
      )
    )
      issue(name + ' clipped ' + text)
  }
  const h = heroes[id]
  prefs.lang = bridge.lang = lang
  document.documentElement.lang = lang === 'tw' ? 'zh-Hant' : lang === 'cn' ? 'zh-Hans' : 'en'
  const moves = [h.passive, ...h.skills]
  me.hero = other.hero = id
  other.name = h.name[0]
  me.hp = 100
  clarity.update(frame)
  shade.hidden = true
  const modal = promptSkills(id)
  width('modal', modal.querySelector('section')!)
  const rows = modal.querySelectorAll<HTMLElement>('.skill-row')
  if (rows.length !== 4) issue('missing abilities')
  rows.forEach((r, i) => {
    width('modal row', r)
    rightAligned('modal', r)
    if (
      Math.abs(
        r.querySelector('small')!.getBoundingClientRect().right -
          rows[0].querySelector('small')!.getBoundingClientRect().right,
      ) > 1
    )
      issue('ragged skill column')
    measure('modal', r.querySelector('h3')!, r, tr(lang, moves[i].name))
    measure('modal description', r.querySelector('p')!, r, tr(lang, moves[i].desc))
  })
  if (show === 'home') return errors
  modal.close()
  modal.remove()
  for (const pad of [true, false]) {
    deck.draw(me, 0, lang, pad, new Set())
    for (const [i, key] of ['q', 'e', 'r'].entries()) {
      const btn = host.querySelector<HTMLButtonElement>('[data-command=' + key + ']')!
      const skill = h.skills[i],
        name = tr(lang, skill.name)
      if (
        !btn.getAttribute('aria-label')?.startsWith(name + ' (') ||
        btn.title !== name + ' · ' + tr(lang, skill.desc)
      )
        issue('bad accessible name ' + key)
    }
  }
  shade.hidden = false
  panel.innerHTML = inGame(bridge)
  width('combat panel', panel.querySelector('.mh-skills')!)
  panel.querySelectorAll<HTMLElement>('section').forEach((r, i) => {
    width('combat row', r)
    rightAligned('combat', r)
    measure('combat', r.querySelector('b')!, r, tr(lang, moves[i].name))
    measure('combat description', r.querySelector('p')!, r, tr(lang, moves[i].desc))
  })
  if (show === 'hud') return errors
  shade.hidden = true
  me.hp = 0
  me.deadUntil = 50
  me.recap = {
    at: ++stamp,
    total: 3702,
    rows: ([0, 1, 2] as const).map((slot) => ({
      source: other.id,
      hero: id,
      via: 'skill',
      kind: 'hero',
      slot,
      amount: 1234,
    })),
  }
  clarity.update(frame)
  root.querySelector<HTMLButtonElement>('[data-recap-toggle]')!.click()
  const hits = root.querySelectorAll<HTMLElement>('.mh-damage')
  if (hits.length !== 3) issue('missing recap')
  hits.forEach((r, i) => {
    width('damage row', r)
    const label = r.querySelector<HTMLElement>('small')!
    const text = tr(lang, h.skills[i].name)
    if (!label.textContent?.endsWith(text)) issue('wrong damage label ' + text)
    width('recap ' + text, label)
    measure('recap', label, r, label.textContent!)
  })
  return errors
}
Object.assign(window, { heroes: HERO_IDS, check })
