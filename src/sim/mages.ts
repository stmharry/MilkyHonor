import type { Cast, Context, Kit, KitGroup } from './kit.ts'
import { inBrush } from './maps.ts'
import { dist, nearest, pos } from './math.ts'
import type { Status, Unit, Vec, Zone } from './types.ts'

const active = (c: Context, u: Unit, key: Status) => (u.buffs[key]?.until ?? 0) > c.now
const health = (u: Unit) => u.hp / u.stats.hp
function weakest(allies: Unit[]) {
  return allies.reduce<Unit | undefined>(
    (best, u) => (!best || health(u) < health(best) ? u : best),
    undefined,
  )
}

// Manual aim wins. A quick cast pointed at an enemy still finds a patient.
// Avoid spending a single-target rescue on a temporary clone.
function patient(c: Cast, range: number, cleanse = false) {
  const friends = c.allies(c.self, range).filter((u) => u.kind === 'hero' && dist(c.self, u) <= range)
  const chosen = friends.find((u) => u.id === c.target?.id) ?? nearest(c.aim, friends)
  if (chosen && (chosen.id === c.target?.id || dist(c.aim, chosen) <= 1.5)) return chosen
  if (cleanse) {
    const cc: Status[] = ['stun', 'airborne', 'taunt', 'fear', 'root', 'silence', 'slow']
    const controlled = weakest(friends.filter((u) => cc.some((key) => active(c, u, key))))
    if (controlled) return controlled
  }
  return weakest(friends) ?? c.self
}

const egg: Kit = {
  hero: {
    id: 'egg',
    name: ['奶蛋', 'Milky Egg', '奶蛋'],
    title: ['沒手也能接', 'No Hands, All Catch', '没手也能接'],
    lanes: ['roam'],
    role: 'tank',
    color: '#ffc957',
    hp: 1630,
    ad: 78,
    armor: 60,
    mr: 44,
    range: 2.1,
    speed: 5.1,
    interval: 1.12,
    passive: {
      name: ['快破才補殼', 'Emergency Eggshell', '快破才补壳'],
      desc: [
        '受傷後生命低於40%，獲得最大生命16%的護盾3秒，冷卻16秒。',
        'Taking damage below 40% health grants a 16% max HP shield for 3s. 16s cooldown.',
        '受伤后生命低于40%，获得最大生命16%的护盾3秒，冷却16秒。',
      ],
    },
    skills: [
      {
        name: ['奶伴一人一層殼', 'Shells for Milkmates', '奶伴一人一层壳'],
        aim: 'self',
        range: 0,
        radius: 5,
        cd: 8,
        cost: 45,
        desc: [
          '為自身與周圍隊友套盾3秒，護盾隨自身最大生命成長。',
          'Shield yourself and nearby allies for 3s. Scales with your max HP.',
          '为自身与周围队友套盾3秒，护盾随自身最大生命成长。',
        ],
      },
      {
        name: ['有種打顆蛋', 'Hit Me, I Dare You', '有种打颗蛋'],
        aim: 'self',
        range: 0,
        radius: 3.5,
        cd: 9,
        cost: 45,
        desc: [
          '定身自守1.5秒，減傷45%。震傷周圍敵人並嘲諷1.3秒。',
          'Plant yourself for 1.5s with 45% damage reduction. Hit nearby foes and taunt them for 1.3s.',
          '定身自守1.5秒，减伤45%。震伤周围敌人并嘲讽1.3秒。',
        ],
      },
      {
        name: ['死亡請假駁回', 'Death Request Denied', '死亡请假驳回'],
        aim: 'area',
        range: 8,
        radius: 1.5,
        cd: 37,
        cost: 80,
        desc: [
          '標記一名友軍或自己5秒。期間若受致命傷，立即以40%生命復活。',
          'Mark one ally or yourself for 5s. Lethal damage instantly revives them at 40% HP.',
          '标记一名友军或自己5秒。期间若受致命伤，立即以40%生命复活。',
        ],
      },
    ],
  },
  struck(c) {
    const u = c.self
    if (u.hp <= 0 || health(u) >= 0.4 || u.state.eggShell > c.now) return
    u.state.eggShell = c.now + 16
    c.shield(u, u.stats.hp * 0.16, 3)
    c.fx('egg-shell', u, 1.4)
  },
  cast(c) {
    const u = c.self,
      s = egg.hero.skills[c.slot]
    if (c.slot === 0) {
      for (const friend of c.allies(u, s.radius))
        c.shield(friend, 52 + u.stats.hp * 0.08 + u.stats.ap * 0.3, 3)
      c.fx('egg-sunrise', u, s.radius)
    } else if (c.slot === 1) {
      c.buff(u, 'root', 1.5)
      c.buff(u, 'reduction', 1.5, 0.45)
      c.fx('egg-guard', u, s.radius)
      for (const enemy of c.enemies(u, s.radius)) {
        c.buff(enemy, 'taunt', 1.3)
        c.damage(enemy, 60 + u.stats.hp * 0.055 + u.stats.ap * 0.5, { type: 'magic', tag: 'egg-guard' })
      }
    } else {
      const friend = patient(c, s.range)
      c.buff(friend, 'revive', 5, 0.4)
      c.fx('egg-dawn', friend, s.radius, u)
    }
  },
}

const bottle: Kit = {
  hero: {
    id: 'bottle',
    name: ['奶瓶', 'Milky Bottle', '奶瓶'],
    title: ['深夜急診', 'Night Shift Nurse', '深夜急诊'],
    lanes: ['roam'],
    role: 'support',
    color: '#ffa687',
    hp: 1240,
    ad: 77,
    armor: 35,
    mr: 37,
    range: 6.6,
    speed: 5.25,
    interval: 1.05,
    magic: true,
    passive: {
      name: ['三下餵最虛', 'Three Sips, No Copay', '三下喂最虚'],
      desc: [
        '每普攻3次，為身邊7米內生命比例最低的隊友或自己補血。',
        'Every third basic attack heals the ally with the lowest HP percentage within 7m, including you.',
        '每普攻3次，为身边7米内生命比例最低的队友或自己回血。',
      ],
    },
    skills: [
      {
        name: ['解控請按奶', 'Press Milk to Cleanse', '解控请按奶'],
        aim: 'area',
        range: 8,
        radius: 1.5,
        cd: 8,
        cost: 45,
        desc: [
          '為一名友軍或自己解除控制、恢復生命並免控0.8秒。',
          'Cleanse and heal one ally or yourself, granting 0.8s of control immunity.',
          '为一名友军或自己解除控制、恢复生命并免控0.8秒。',
        ],
      },
      {
        name: ['奶池敵我溫差', 'Hot for Foes Only', '奶池敌我温差'],
        aim: 'area',
        range: 6,
        radius: 3.8,
        cd: 9,
        cost: 55,
        desc: [
          '灑下溫熱的奶泉，持續4秒。每半秒治療範圍內友軍並燙傷敵人。',
          'Spill warm milk for 4s. Every half second, heal allies and scald enemies in the pool.',
          '洒下温热的奶泉，持续4秒。每半秒治疗范围内友军并烫伤敌人。',
        ],
      },
      {
        name: ['全家加奶加蓋', 'Family Refill & Lid', '全家加奶加盖'],
        aim: 'self',
        range: 0,
        radius: 9,
        cd: 34,
        cost: 80,
        desc: [
          '為身邊友軍與自己大量回血，並獲得護盾與25%減傷，持續3秒。',
          'Restore a large amount of health to yourself and nearby allies. Grant a shield and 25% damage reduction for 3s.',
          '为身边友军与自己大量回血，并获得护盾与25%减伤，持续3秒。',
        ],
      },
    ],
  },
  basic(c, _target, damage) {
    const u = c.self
    u.state.bottleDrops = ((u.state.bottleDrops ?? 0) + 1) % 3
    if (u.state.bottleDrops === 0) {
      const friend = weakest(c.allies(u, 7))
      if (friend && friend.hp < friend.stats.hp) {
        c.heal(friend, 38 + 3 * u.level + 0.2 * u.stats.ap)
        c.fx('bottle-drip', u, 0.6, friend)
      }
    }
    return damage
  },
  cast(c) {
    const u = c.self,
      s = bottle.hero.skills[c.slot],
      ap = u.stats.ap
    if (c.slot === 0) {
      const friend = patient(c, s.range, true)
      c.cleanse(friend)
      c.buff(friend, 'immune', 0.8)
      c.heal(friend, 90 + 7 * u.level + 0.55 * ap)
      c.fx('bottle-pulse', friend, s.radius, u)
    } else if (c.slot === 1) {
      c.fx('bottle-spill', c.aim, s.radius)
      c.zone('bottle-warmth', pos(c.aim), s.radius, 4, 0.5, (z) => {
        for (const ally of c.allies(z, z.r)) c.heal(ally, 18 + 1.5 * u.level + 0.11 * ap)
        for (const foe of c.enemies(z, z.r))
          c.damage(foe, 15 + u.level + 0.1 * ap, { type: 'magic', tag: z.tag })
      })
    } else {
      c.fx('bottle-lanterns', u, s.radius)
      for (const ally of c.allies(u, s.radius)) {
        c.heal(ally, 195 + 13 * u.level + 0.85 * ap)
        c.shield(ally, 86 + 5 * u.level + 0.35 * ap, 3)
        c.buff(ally, 'reduction', 3, 0.25)
      }
    }
  },
}

const mineTag = 'trickster-mine'
function mines(c: Context) {
  return c.world.zones.filter((z) => z.tag === mineTag && z.source === c.self.id && z.until > c.now)
}

function poison(c: Context, foe: Unit) {
  // Refresh the dose instead of stacking a new damage stream per mist pulse.
  const dose = (foe.state.tricksterDose ?? 0) + 1
  foe.state.tricksterDose = dose
  c.buff(foe, 'poison', 3)
  const damage = 14 + c.self.level * 2 + c.self.stats.ap * 0.12
  for (const delay of [0.75, 1.75, 2.75])
    c.after(delay, () => {
      if (foe.hp <= 0 || foe.state.tricksterDose !== dose || !active(c, foe, 'poison')) return
      c.damage(foe, damage, { type: 'magic', tag: 'trickster-poison', secondary: true })
    })
}

function bloom(c: Context, center: Vec, radius: number, mine?: Zone) {
  if (mine) {
    if (mine.until <= c.now) return
    mine.until = c.now
  }
  const tag = mine ? 'trickster-pop' : 'trickster-bloom'
  const power = mine
    ? 92 + 6 * c.self.level + 0.65 * c.self.stats.ap
    : 188 + 11 * c.self.level + 1.05 * c.self.stats.ap
  c.fx(tag, center, radius)
  for (const foe of c.enemies(center, radius)) {
    if (mine) c.buff(foe, 'stun', 1)
    else c.buff(foe, 'slow', 2, 0.45)
    poison(c, foe)
    c.damage(foe, power, { type: 'magic', tag })
  }
}

const trickster: Kit = {
  hero: {
    id: 'trickster',
    name: ['奶屎', 'Milky Poo', '奶屎'],
    title: ['有味青年', 'A Man of Scents', '有味青年'],
    lanes: ['roam', 'mid'],
    role: 'mage',
    color: '#b5cf62',
    hp: 1140,
    ad: 79,
    armor: 30,
    mr: 32,
    range: 6.8,
    speed: 5.35,
    interval: 1.02,
    magic: true,
    passive: {
      name: ['中毒催屎員', 'Poison Pooper', '中毒催屎员'],
      desc: [
        '技能使敵人中毒3秒。普攻命中中毒敵人時加傷並使「草裡有驚屎」冷卻縮短0.6秒。',
        'Skills poison for 3s. Basics against poisoned foes deal extra damage and shave 0.6s off Landmine No. 2.',
        '技能使敌人中毒3秒。普攻命中中毒敌人时加伤并使「草里有惊屎」冷却缩短0.6秒。',
      ],
    },
    skills: [
      {
        name: ['草裡有驚屎', 'Landmine No. 2', '草里有惊屎'],
        aim: 'area',
        range: 7,
        radius: 2.5,
        cd: 5,
        cost: 35,
        desc: [
          '埋下隱形香雷，0.6秒後就緒。敵人靠近時炸傷並暈眩1秒。可存4枚，持續20秒，草中延長至35秒。',
          'Hide a mine. Arms in 0.6s, then explodes on approach to damage and stun for 1s. Up to 4 mines, lasting 20s or 35s in grass.',
          '埋下隐形香雷，0.6秒后就绪。敌人靠近时炸伤并眩晕1秒。可存4枚，持续20秒，草中延长至35秒。',
        ],
      },
      {
        name: ['人溜味還在', 'Gone with the Wind', '人溜味还在'],
        aim: 'dash',
        range: 4.5,
        radius: 3,
        cd: 9,
        cost: 50,
        desc: [
          '側滑隱身1.8秒，原地留下3秒毒霧，持續傷害並減速30%。',
          'Slip away in stealth for 1.8s. Leave 3s of damaging mist that slows foes by 30%.',
          '侧滑隐身1.8秒，原地留下3秒毒雾，持续伤害并减速30%。',
        ],
      },
      {
        name: ['奶蛙放屁連環爆', 'Chain Reekaction', '奶蛙放屁连环爆'],
        aim: 'area',
        range: 8,
        radius: 4.2,
        cd: 27,
        cost: 75,
        desc: [
          '0.5秒後引爆目標區域，造成傷害並減速45%持續2秒，再依序引爆自己的所有香雷。',
          'After 0.5s, blast the area and slow foes by 45% for 2s. Then detonate all your mines in sequence.',
          '0.5秒后引爆目标区域，造成伤害并减速45%持续2秒，再依次引爆自己的所有香雷。',
        ],
      },
    ],
  },
  basic(c, target, damage) {
    if (!active(c, target, 'poison')) return damage
    c.self.cd[0] = Math.max(0, c.self.cd[0] - 0.6)
    c.fx('trickster-whiff', target, 0.8)
    return damage + 22 + 2 * c.self.level + 0.25 * c.self.stats.ap
  },
  cast(c) {
    const u = c.self,
      s = trickster.hero.skills[c.slot],
      at = pos(c.aim)
    if (c.slot === 0) {
      const existing = mines(c)
      if (existing.length >= 4) existing[0].until = c.now
      const lifetime = inBrush(c.arena, at) >= 0 ? 35 : 20
      c.zone(
        mineTag,
        at,
        s.radius,
        lifetime,
        0.1,
        (z) => {
          if (c.now >= z.start + 0.6 && c.enemies(z, 1.15).length) bloom(c, z, z.r, z)
        },
        true,
      )
    } else if (c.slot === 1) {
      const origin = pos(u)
      c.fx('trickster-slip', origin, s.radius)
      c.zone('trickster-mist', origin, s.radius, 3, 0.5, (z) => {
        for (const foe of c.enemies(z, z.r)) {
          c.buff(foe, 'slow', 0.8, 0.3)
          poison(c, foe)
          c.damage(foe, 16 + u.level + 0.12 * u.stats.ap, { type: 'magic', tag: z.tag })
        }
      })
      c.dash(u, at, 0.18)
      c.buff(u, 'stealth', 1.8)
    } else {
      c.fx('trickster-bloom-tell', at, s.radius)
      c.after(0.5, () => bloom(c, at, s.radius))
      // Snapshot only this caster's traps. A proximity trigger during the
      // warning consumes its mine and cannot produce a second explosion.
      mines(c).forEach((mine, i) => {
        c.after(0.7 + i * 0.2, () => bloom(c, mine, mine.r, mine))
      })
    }
  },
}

export const mages: KitGroup = { egg, bottle, trickster }
