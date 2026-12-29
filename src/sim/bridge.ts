import { augmentIds, augments, choiceDeadline, compatible, deal, has, stages, type Augment } from './augments.ts'
import { takedownGrowth } from './bridge-growth.ts'
import { refund } from './cooldowns.ts'
import { roll, type BotStyle } from './bots/style.ts'
import { items, type Item } from './items/catalog.ts'
import { heroes } from './heroes.ts'
import type { Game } from './game.ts'
import type { Context } from './kit.ts'
import type { Action, ClassId, HeroId, Slot, Unit } from './types.ts'
import { award, refresh } from './units.ts'

function draw(u: Unit, seed: number, until: number, roll = 0) {
  const owned = u.augments!
  return deal(seed, u.id, owned.length, until, owned, roll, heroes[u.hero!].range < 4)
}

// Both level and revision belong to the action. An old card tap can't
// select a replacement and a replayed redraw can't use the other charge.
export function reroll(u: Unit, seed: number, action: Action) {
  const hand = u.offer
  if (!hand || !u.augments || !u.rerolls || u.bot || action.level !== hand.level) return
  const roll = hand.roll ?? 0
  if (action.roll !== roll) return
  u.offer = draw(u, seed, hand.until, roll + 1)
  u.rerolls--
}

export function choose(g: Game, u: Unit, action: Action) {
  const hand = u.offer
  const slot = action.slot
  if (
    g.world.mode !== 'aram' ||
    !u.augments ||
    !hand ||
    action.level !== hand.level ||
    (action.roll ?? 0) !== (hand.roll ?? 0) ||
    (slot !== 0 && slot !== 1 && slot !== 2)
  )
    return
  const id = hand.choices[slot]
  if (!compatible(u.augments, id)) return
  delete u.offer
  u.augments = [...u.augments, id]
  if (id === 'goose') award(u, 500)
  refresh(u)
  g.event('effect', u, u, { tag: 'augment-' + id, radius: 2 })
}

const favorites: Readonly<Record<Augment, BotStyle['archetype']>> = {
  shredder: 'brawler',
  deft: 'brawler',
  colossus: 'brawler',
  last: 'brawler',
  duality: 'brawler',
  rabble: 'brawler',
  blood: 'brawler',
  phantom: 'brawler',
  symphony: 'brawler',
  drawSword: 'brawler',
  mysticPunch: 'brawler',

  frost: 'guardian',
  cheer: 'guardian',
  thorn: 'guardian',
  firstAid: 'guardian',
  tankEngine: 'guardian',
  slap: 'guardian',
  barrier: 'guardian',
  celestial: 'guardian',
  vitality: 'guardian',
  bunker: 'guardian',
  goliath: 'guardian',

  goose: 'splitter',
  siege: 'splitter',
  chain: 'splitter',
  tempo: 'splitter',
  scoped: 'splitter',
  siphon: 'splitter',
  marksmage: 'splitter',
  hatter: 'splitter',
  curse: 'splitter',
  tapDancer: 'splitter',

  drift: 'skirmisher',
  exec: 'skirmisher',
  breadE: 'skirmisher',
  micro: 'skirmisher',
  bomber: 'skirmisher',
  surge: 'skirmisher',
  giantSlayer: 'skirmisher',
  withHaste: 'skirmisher',
  axiomSurge: 'skirmisher',
  refill: 'skirmisher',
  glassCannon: 'skirmisher',
  dashing: 'skirmisher',

  fountain: 'tactician',
  mindMatter: 'tactician',
  breadQ: 'tactician',
  overdrive: 'tactician',
  windup: 'tactician',
  overclock: 'tactician',
  eureka: 'tactician',
  evil: 'tactician',
  spellwake: 'tactician',
  reload: 'tactician',
  comet: 'tactician',
  conduit: 'tactician',
  gauntlet: 'tactician',
}

export function preferred(u: Unit, role: ClassId, style?: BotStyle): Slot {
  const cards = u.offer!.choices
  const hero = heroes[u.hero!]
  const s = u.stats
  // A bot may still be saving for its second item. Only look ahead to the
  // next two purchases in its own build, including during a takeover.
  const next = u.build.filter((item) => !u.items.includes(item)).slice(0, 2)
  const plans = (stat: keyof Item['bonus']) => next.some((item) => items[item]?.bonus[stat])
  const projected = (stat: 'ap' | 'haste') =>
    next.reduce((total, item) => total + (items[item]?.bonus[stat] ?? 0), s[stat])
  const is = (...ids: HeroId[]) => ids.includes(hero.id)
  const fast = s.interval < hero.interval * 0.75 || plans('attackSpeed') || has(u, 'deft') || has(u, 'tempo')
  const mobile = hero.skills.some((skill) => skill.aim === 'dash')
  const attacks = role === 'marksman' || role === 'fighter' || fast
  const power = s.ap >= 60 || plans('ap') || has(u, 'evil') || has(u, 'duality')
  const health = has(u, 'tankEngine') || has(u, 'colossus') || has(u, 'celestial') || has(u, 'vitality')
  const bread = has(u, 'breadQ') || has(u, 'breadE')
  const utility = role === 'tank' || role === 'support'
  // Role fit is worth four, a personality preference three and synergy one.
  // A card that cannot pay off scores below zero even for its biggest fan.
  const fit = (id: Augment) => {
    const natural = augments[id].likes.includes(role) ? 4 : 0
    switch (id) {
      case 'hatter':
        return u.hats ? 5 + u.hats : natural
      case 'barrier':
        if (s.lifesteal || s.spellVamp) return natural + 2
        return plans('lifesteal') || plans('spellVamp') ? natural : -1
      case 'fountain':
        return u.mp < s.mp * 0.25 ? 5 : natural
      case 'surge':
        return s.crit > 0.75 ? 2 : natural
      case 'slap':
        // Only enemy stuns, roots and launches count. Egg roots itself.
        if (is('powder', 'bean', 'frog', 'rooster', 'little', 'trickster')) return 6
        return is('sigma', 'dog', 'mai', 'fish') ? 2 : -2
      case 'firstAid':
        return is('egg', 'bottle', 'soy') ? 6 : natural
      case 'breadQ':
      case 'breadE': {
        const skill = hero.skills[id === 'breadQ' ? 0 : 1]
        return natural + (skill.aim === 'dash' || skill.cd >= 9 ? 1 : 0)
      }
      case 'mindMatter':
        return natural + (plans('mp') || u.items.some((item) => items[item]?.bonus.mp) ? 1 : 0)
      case 'siege':
        return natural + (attacks && hero.range >= 4 ? 1 : 0)
      case 'exec':
        return natural + (role === 'assassin' ? 1 : 0)
      case 'tankEngine':
        return natural + (utility || plans('hp') ? 1 : 0)
      case 'vitality':
      case 'goliath':
        return natural + (health || has(u, 'rabble') || has(u, 'firstAid') ? 1 : 0)
      case 'rabble':
        return natural + (health || bread ? 1 : 0)
      case 'celestial':
        return utility ? 5 : 0
      case 'giantSlayer':
        return health || role === 'tank' ? 1 : natural
      case 'glassCannon':
        return utility || health ? -1 : natural + (has(u, 'giantSlayer') ? 1 : 0)
      case 'drawSword':
        // Don't throw away a range investment or force a caster into melee.
        if (hero.range < 4 || hero.magic || has(u, 'scoped')) return -2
        return style?.archetype === 'brawler' && (health || mobile) ? 5 : 1
      case 'withHaste': {
        // 25 global haste gives the former 20% cooldown reduction. Slot
        // bonuses and flat refunds never contribute to movement speed.
        const haste = projected('haste')
        if (haste >= 25 || has(u, 'windup')) return 6
        return haste ? 2 : -1
      }
      case 'micro':
        return has(u, 'withHaste') ? 6 : natural
      case 'windup':
        // Each pulse of a damaging zone or multi-hit cast can earn a stack.
        if (is('soy', 'bottle', 'mouse', 'mai') || has(u, 'withHaste')) return 6
        return natural + (bread || has(u, 'evil') || has(u, 'micro') ? 1 : 0)
      case 'axiomSurge':
        if (has(u, 'exec') || has(u, 'overdrive') || u.score.kills + u.score.assists >= 3) return 6
        return hero.skills[2].cd >= 34 ? 5 : natural
      case 'overclock':
        // A flat second matters most on already short Q/E timers.
        if (bread || s.flatCdr || has(u, 'withHaste') || has(u, 'rabble') || has(u, 'spellwake')) return 6
        return natural + (Math.min(hero.skills[0].cd, hero.skills[1].cd) <= 6 ? 1 : 0)
      case 'eureka': {
        const haste = Math.floor(projected('ap') / 4)
        // Match Overclock's global bonus before betting on AP alone.
        if (haste >= 60) return 7
        if (haste >= 40) return has(u, 'evil') || has(u, 'withHaste') ? 6 : 5
        if (has(u, 'evil') || (fast && has(u, 'duality'))) return natural
        return haste ? 1 : -1
      }
      case 'dashing':
        return natural + (mobile ? 1 : 0)
      case 'curse':
        return natural + (has(u, 'duality') || has(u, 'marksmage') || has(u, 'colossus') ? 1 : 0)
      case 'tapDancer':
        return natural + (attacks && s.speed > hero.speed * 1.1 ? 1 : 0)
      case 'siphon':
      case 'gauntlet':
        return natural + (s.crit >= 0.15 || plans('crit') || (id === 'gauntlet' && power) ? 1 : 0)
      case 'marksmage':
        if (!power) return -1
        return attacks ? 6 : natural
      case 'evil':
        return hero.magic || has(u, 'marksmage') ? 6 : -1
      case 'duality':
        return attacks && (hero.magic || has(u, 'marksmage')) ? 6 : natural
      case 'spellwake':
      case 'conduit':
        return natural + (power && !utility ? 1 : 0)
      case 'deft':
      case 'scoped':
      case 'symphony':
        return natural + (fast ? 1 : 0)
      case 'mysticPunch':
        if (u.items.includes('dawn') || next.includes('dawn') || has(u, 'duality') || has(u, 'marksmage')) return 6
        return fast ? 5 : natural
      default:
        return natural
    }
  }
  const weight = (id: Augment) => {
    const base = fit(id)
    if (!style) return base
    // Break ties by card, independent of both slot order and the deck RNG.
    // A growth specialist can invest in Hatter even before buying a hat.
    const bonus = base >= 0 && favorites[id] === style.archetype ? (id === 'hatter' ? 5 : 3) : 0
    return base + bonus + roll(style.key, 64, augmentIds.indexOf(id))
  }
  let best: Slot = 0
  const scores = cards.map(weight)
  for (const i of [1, 2] as const) if (scores[i] > scores[best]) best = i
  return best
}

export function bridgeTurn(g: Game, u: Unit, seed: number, style?: BotStyle) {
  const now = g.world.time
  const round = u.augments!.length
  const stage = stages[round]
  if (!stage || u.level < stage.level) return
  const hand = (u.offer ??= draw(u, seed, choiceDeadline(now, u.bot)))
  if (!u.bot || now < hand.until) return
  const slot = preferred(u, heroes[u.hero!].role, style)
  choose(g, u, { type: 'augment', level: hand.level, roll: hand.roll, slot })
}

export const bounty = (u: Unit, coins: number) => (has(u, 'goose') ? coins * 1.45 : coins)

export function reward(c: Context) {
  const u = c.self
  takedownGrowth(c)
  if (has(u, 'hatter')) {
    u.hats!++
    refresh(u)
    c.fx('cappa', u, 1.5)
  }
  if (has(u, 'refill') && u.hp > 0) {
    c.heal(u, 0.15 * u.stats.hp)
    refund(c, .5, 0, true)
  }
}

export function detonate(c: Context, victim: Unit) {
  if (!has(c.self, 'bomber')) return
  c.fx('augment-burst', victim, 4)
  for (const target of c.enemies(victim, 4))
    c.damage(target, victim.stats.hp * 0.18, { type: 'true', secondary: true, tag: 'augment-burst' })
}
