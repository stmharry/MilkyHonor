import type { Cast, Context, Kit } from './kit.ts'
import { inBrush } from './maps.ts'
import { add, clamp, dir, dist, dot, pos, sub, toward } from './math.ts'
import type { Unit, Vec } from './types.ts'

function power(u: Unit, base: number, ratio: number) {
  return base * (1 + 0.05 * (u.level - 1)) + ratio * u.stats.ad
}

// Keep marks on the victim so switching targets preserves both counts and
// despawned minions leave no counters behind. Two Mais cannot share a stack.
function plushBonus(c: Context, v: Unit) {
  const u = c.self
  if (u.hero !== 'mai' || u.hp <= 0 || v.buffs.invulnerable) return 0
  const count = 'maiMarks' + u.id,
    until = 'maiUntil' + u.id
  const marks = v.state[until] > c.now + 1e-7 ? v.state[count] + 1 : 1
  if (marks < 3) {
    v.state[count] = marks
    v.state[until] = c.now + 4
    return 0
  }
  delete v.state[count]
  delete v.state[until]
  c.fx('mai-cotton', v, 1.4)
  c.heal(u, power(u, 24, 0.18))
  c.buff(u, 'haste', 1.2, 0.18)
  return power(u, 38, 0.42)
}

function hit(c: Cast, v: Unit, damage: number, tag: string) {
  c.damage(v, damage + plushBonus(c, v), { tag })
}

// Include the round ends, even for a dash that stops against terrain.
function intersects(from: Vec, to: Vec, p: Vec, radius: number) {
  const axis = dir(from, to)
  const along = clamp(dot(sub(p, from), axis), 0, dist(from, to))
  return dist(p, add(from, axis, along)) <= radius
}

function rip(c: Cast) {
  const { self: u, direction } = c
  const { range, radius } = mai.hero.skills[0]
  const from = pos(u),
    tip = add(from, direction, range)
  // All three snaps cover the same lane as Mai lunges into it.
  if (!u.buffs.root) c.dash(u, toward(u, c.aim, 1.6), 0.15)
  const snap = (last: boolean) => {
    if (u.buffs.stun || u.buffs.airborne || u.buffs.stasis || u.buffs.fear) return
    c.fx('mai-bite', from, radius, tip)
    const splash = 2.2
    if (last) c.fx('mai-rip', tip, splash)
    for (const v of c.enemies(from, range + splash)) {
      const caught = intersects(from, tip, v, radius + v.r)
      if (!caught && !(last && dist(tip, v) <= splash + v.r * 0.5)) continue
      c.buff(v, 'armorShred', 3, 0.2)
      if (last) c.buff(v, 'slow', 0.8, 0.35)
      const bonus = last && v.hp < v.stats.hp / 2 ? 1.5 : 1
      hit(c, v, last ? power(u, 60, 0.5) * bonus : power(u, 29, 0.27), last ? 'mai-rip' : 'mai-bite')
    }
  }
  c.after(0.15, () => snap(false))
  c.after(0.3, () => snap(false))
  c.after(0.45, () => snap(true))
}

function brushSpeed(c: Context) {
  const u = c.self
  if (inBrush(c.arena, u) >= 0) u.state.maiBrush = c.now
  const until = u.state.maiBrush + 1.5
  const haste = u.buffs.haste
  if (until > c.now + 1e-7 && (!haste || (haste.value <= 0.12 && haste.until < until)))
    c.buff(u, 'haste', until - c.now, 0.12)
}

function ambush(c: Cast) {
  const u = c.self,
    from = pos(u)
  // Check the grace period at takeoff and the actual path at landing. A
  // glancing pass through a tuft can fall entirely between simulation ticks.
  if (!c.echo) brushSpeed(c)
  const recent = u.state.maiBrush + 2 >= c.now - 1e-7
  c.dash(u, c.aim, 0.25, false, () => {
    if (!c.echo) brushSpeed(c)
    const enhanced = recent || c.arena.brush.some((b) => intersects(from, u, b, b.r))
    const radius = enhanced ? 3.8 : mai.hero.skills[1].radius
    c.fx('mai-stink', u, radius)
    for (const v of c.enemies(u, radius)) {
      hit(c, v, power(u, 90, 0.75), 'mai-stink')
      c.buff(v, 'fear', enhanced ? 1.45 : 1.05)
    }
    c.zone('mai-stink', u, radius, 2.4, 0.4, (zone) => {
      for (const v of c.enemies(zone, radius)) {
        c.buff(v, 'slow', 0.4, 0.2)
        // The zone ticks immediately. Landing already dealt the first hit.
        if (enhanced && c.now > zone.start) hit(c, v, power(u, 12, 0.1), 'mai-stink')
      }
    })
  })
}

function cyclone(c: Cast) {
  const u = c.self,
    { radius } = mai.hero.skills[2]
  delete u.buffs.slow
  u.state.maiShakeUntil = c.now + 1.6
  c.buff(u, 'reduction', 1.6, 0.4)
  // Track each spray independently of slows from Mai’s other skills.
  const sprays = new Map<number, number>()
  const pulse = () => {
    c.fx('mai-spray', u, radius)
    for (const v of c.enemies(u, radius)) {
      const stacks = v.buffs.slow ? (sprays.get(v.id) ?? 0) + 1 : 1
      c.buff(v, 'slow', 0.7, stacks / 10)
      if (v.buffs.slow?.source === u.id) sprays.set(v.id, stacks)
      hit(c, v, power(u, 32, 0.24), 'mai-spray')
    }
  }
  for (let i = 1; i <= 4; i++) c.after(0.35 * i, pulse)
  c.after(1.6, () => {
    c.fx('mai-splash', u, radius)
    for (const v of c.enemies(u, radius)) {
      hit(c, v, power(u, 175, 1.05), 'mai-splash')
      c.buff(v, 'airborne', 0.85)
      if (v.buffs.airborne?.source === u.id) {
        const away = dist(u, v) > 0.001 ? dir(u, v) : u.dir
        c.dash(v, add(v, away, 3.5), 0.3)
      }
    }
    for (const ally of c.allies(u, radius)) c.buff(ally, 'haste', 1.5, 0.25)
  })
}

export const mai: Kit = {
  hero: {
    id: 'mai',
    name: ['奶麥', 'Milky Mai', '奶麦'],
    title: ['拆家冰眸', 'Ice-Eyed Menace', '拆家冰眸'],
    role: 'fighter',
    lanes: ['jungle', 'clash'],
    color: '#6ec8ff',
    hp: 1420,
    ad: 92,
    armor: 44,
    mr: 36,
    range: 2.3,
    speed: 5.35,
    interval: 0.92,
    passive: {
      name: ['拆家本能', 'Plush Shredder', '拆家本能'],
      desc: [
        '普攻與技能命中疊加 4 秒標記。滿 3 層撕出棉花，追加物理傷害、少量回血並加速 18%，持續 1.2 秒。在草叢內及離開後 1.5 秒加速 12%。',
        'Basics and skill hits mark each foe for 4s. At 3 marks, tear out the stuffing for bonus physical damage, a small heal and 18% speed for 1.2s. Gain 12% speed in brush and for 1.5s after leaving.',
        '普攻与技能命中叠加 4 秒标记。满 3 层撕出棉花，追加物理伤害、少量回血并加速 18%，持续 1.2 秒。在草丛内及离开后 1.5 秒加速 12%。',
      ],
    },
    skills: [
      {
        name: ['瘋狂撕咬', 'Stuffing Ripper', '疯狂撕咬'],
        desc: [
          '向前撲咬，0.45 秒內沿直線咬 3 口，降低護甲 20%，持續 3 秒。最後一口炸出棉花，緩速 35% 持續 0.8 秒，對生命低於一半的敵人多造成 50% 傷害。',
          'Lunge and bite 3 times in a line over 0.45s, shredding 20% armor for 3s. The last bite scatters stuffing, slows by 35% for 0.8s and deals 50% more damage below half health.',
          '向前扑咬，0.45 秒内沿直线咬 3 口，降低护甲 20%，持续 3 秒。最后一口炸出棉花，减速 35% 持续 0.8 秒，对生命低于一半的敌人多造成 50% 伤害。',
        ],
        aim: 'line',
        range: 4.8,
        radius: 1.45,
        cd: 6,
        cost: 35,
      },
      {
        name: ['草叢臭彈', 'Bush Stink Ambush', '草丛臭弹'],
        desc: [
          '撲向落點，傷害並恐懼 3.1 米內敵人 1.05 秒，留下緩速 20% 的臭氣 2.4 秒。從草叢出發、穿過或撲入草叢，或離草 2 秒內施放，範圍增至 3.8 米，恐懼 1.45 秒，臭氣每 0.4 秒造成傷害。',
          'Dash and damage foes within 3.1m, fearing them for 1.05s. The cloud slows by 20% for 2.4s. Dash from, through or into brush, or within 2s of leaving, for a 3.8m radius, 1.45s fear and damage every 0.4s.',
          '扑向落点，伤害并恐惧 3.1 米内敌人 1.05 秒，留下减速 20% 的臭气 2.4 秒。从草丛出发、穿过或扑入草丛，或离草 2 秒内施放，范围增至 3.8 米，恐惧 1.45 秒，臭气每 0.4 秒造成伤害。',
        ],
        aim: 'dash',
        range: 5.2,
        radius: 3.1,
        cd: 10.5,
        cost: 45,
      },
      {
        name: ['究極甩水', 'Post-Bath Cyclone', '究极甩水'],
        desc: [
          '解除緩速。甩水 1.6 秒，期間只能以 75% 移速移動，減傷 40%。每 0.35 秒甩水一圈，共 4 次，每次疊加 10% 緩速。最後一波擊退 3.5 米並擊飛 0.85 秒，附近友軍加速 25% 持續 1.5 秒。',
          'Clear slows. For 1.6s, move at 75% speed and take 40% less damage. You can’t attack or cast. Spray all around 4 times, 0.35s apart, stacking a 10% slow per hit. The final splash knocks foes back 3.5m and up for 0.85s. Nearby allies gain 25% speed for 1.5s.',
          '解除减速。甩水 1.6 秒，期间只能以 75% 移速移动，减伤 40%。每 0.35 秒甩水一圈，共 4 次，每次叠加 10% 减速。最后一波击退 3.5 米并击飞 0.85 秒，附近友军加速 25% 持续 1.5 秒。',
        ],
        aim: 'self',
        range: 0,
        radius: 5.2,
        cd: 28,
        cost: 75,
      },
    ],
  },
  tick: brushSpeed,
  basic(c, v, damage) {
    return damage + plushBonus(c, v)
  },
  cast(c) {
    if (c.slot === 0) rip(c)
    else if (c.slot === 1) ambush(c)
    else cyclone(c)
  },
}
