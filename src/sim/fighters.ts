import { mai } from './mai.ts'
import { inBrush } from './maps.ts'
import type { Context, Kit, KitGroup } from './kit.ts'
import { add, clamp, dir, dist, dot, pos, rotate, sub, toward } from './math.ts'
import type { Skill, Status, Unit, Vec, Words } from './types.ts'

function skill(
  name: Words,
  desc: Words,
  aim: Skill['aim'],
  range: number,
  radius: number,
  cd: number,
  cost: number,
): Skill {
  return { name, desc, aim, range, radius, cd, cost }
}
function power(u: Unit, base: number, ratio: number) {
  return base * (1 + 0.05 * (u.level - 1)) + ratio * u.stats.ad
}
function active(c: Context, u: Unit, key: Status) {
  return (u.buffs[key]?.until ?? 0) > c.now
}
function interrupted(c: Context) {
  return (
    c.self.hp <= 0 ||
    active(c, c.self, 'stun') ||
    active(c, c.self, 'airborne') ||
    active(c, c.self, 'fear') ||
    active(c, c.self, 'stasis')
  )
}
function movable(c: Context, u: Unit) {
  return (
    u.hp > 0 &&
    u.kind !== 'tyrant' &&
    u.kind !== 'overlord' &&
    !active(c, u, 'immune') &&
    !active(c, u, 'stasis')
  )
}
// Test the whole swept segment, including the round ends.
function inPath(from: Vec, to: Vec, p: Vec, width: number) {
  const d = dir(from, to)
  return dist(p, add(from, d, clamp(dot(sub(p, from), d), 0, dist(from, to)))) <= width
}
function pathEnemies(c: Context, from: Vec, to: Vec, width: number) {
  return c.enemies(from, dist(from, to) + width).filter((u) => inPath(from, to, u, width + u.r))
}

const frog: Kit = {
  hero: {
    id: 'frog',
    name: ['奶蛙', 'Milky Frog', '奶蛙'],
    title: ['池畔拳王', 'Pondweight Champ', '池畔拳王'],
    lanes: ['clash'],
    role: 'fighter',
    color: '#54c990',
    hp: 1450,
    ad: 94,
    armor: 46,
    mr: 36,
    range: 2.3,
    speed: 5.2,
    interval: 0.97,
    passive: {
      name: ['忍笑兩秒拳', 'Hold the Laugh', '忍笑两秒拳'],
      desc: [
        '站定停手 2 秒，下一拳加傷並緩速。',
        'Stand idle for 2s. Your next basic packs extra damage and a slow.',
        '站定停手 2 秒，下一拳加伤并减速。',
      ],
    },
    skills: [
      skill(
        ['買一拳送兩拳', 'Buy One, Get Bruised', '买一拳送两拳'],
        [
          '向前連打三拳，最後一拳最重。',
          'Throw three straight punches. Save the heavy one for last.',
          '向前连打三拳，最后一拳最重。',
        ],
        'line',
        6,
        0.85,
        5.5,
        35,
      ),
      skill(
        ['翻滾碰瓷拳', 'Roll & Retaliate', '翻滚碰瓷拳'],
        [
          '翻滾減傷 55%。一秒內挨打就回敬一記暈拳。',
          'Roll with 55% damage reduction. Take a hit within 1s to stun nearby foes.',
          '翻滚减伤 55%。一秒内挨打就回敬一记晕拳。',
        ],
        'dash',
        4.8,
        3.2,
        9,
        45,
      ),
      skill(
        ['嘎嘎墜辣蝦', 'Prawn Slam', '嘎嘎坠辣虾'],
        [
          '躍過障礙，重拳落地擊飛周圍敵人。',
          'Leap over terrain and punch the ground. Everyone nearby gets airtime.',
          '跃过障碍，重拳落地击飞周围敌人。',
        ],
        'area',
        8.5,
        3.7,
        27,
        75,
      ),
    ],
  },
  tick(c) {
    const u = c.self,
      s = u.state
    if (s.frogReady) return
    const busy = u.moving || interrupted(c) || Math.max(u.lastAttackAt, u.lastCastAt) > c.now - c.dt
    s.frogIdle = busy ? 0 : (s.frogIdle || 0) + c.dt
    if (s.frogIdle >= 2) {
      s.frogReady = 1
      c.fx('frog-ready', u, 1.5)
    }
  },
  basic(c, v, damage) {
    const s = c.self.state
    s.frogIdle = 0
    if (!s.frogReady) return damage
    s.frogReady = 0
    c.buff(v, 'slow', 1, 0.35)
    c.fx('frog-chin', v, 1.4)
    return damage + power(c.self, 55, 0.55)
  },
  cast(c) {
    const { self: u, slot, direction, aim } = c
    const { range, radius } = frog.hero.skills[slot]
    u.state.frogIdle = 0
    if (slot === 0) {
      const jab = (last: boolean) => {
        if (interrupted(c)) return
        const end = add(u, direction, range)
        c.fx(last ? 'frog-cross' : 'frog-jab', u, radius, end)
        for (const v of pathEnemies(c, u, end, radius))
          c.damage(v, last ? power(u, 55, 0.48) : power(u, 28, 0.28), { tag: 'frog-jab' })
      }
      jab(false)
      c.after(0.15, () => jab(false))
      c.after(0.3, () => jab(true))
    } else if (slot === 1) {
      c.buff(u, 'reduction', 1, 0.55)
      c.fx('frog-roll', u, 1, aim)
      c.dash(u, aim, 0.25)
      // Watch hits on the caster so copied rolls can counter too.
      const previousHit = u.lastHitAt,
        deadline = c.now + 1
      const guard = () => {
        if (u.lastHitAt > previousHit && u.lastHitAt <= deadline) {
          c.fx('frog-counter', u, radius)
          for (const v of c.enemies(u, radius)) {
            c.damage(v, power(u, 110, 0.9), { tag: 'frog-counter' })
            c.buff(v, 'stun', 0.7)
          }
        } else if (c.now < deadline) c.after(c.dt, guard)
      }
      c.after(c.dt, guard)
    } else {
      c.zone('frog-skyfall', aim, radius, 0.55, 1, () => {})
      c.dash(u, aim, 0.55, true, () => {
        c.fx('frog-impact', u, radius)
        for (const v of c.enemies(u, radius)) {
          c.damage(v, power(u, 245, 1.25), { tag: 'frog-impact' })
          c.buff(v, 'airborne', 1)
        }
      })
    }
  },
}

const cat: Kit = {
  hero: {
    id: 'cat',
    name: ['奶貓', 'Milky Cat', '奶猫'],
    title: ['月下飛賊', 'Moonlight Burglar', '月下飞贼'],
    lanes: ['jungle'],
    role: 'assassin',
    color: '#bc91ef',
    hp: 1140,
    ad: 101,
    armor: 33,
    mr: 30,
    range: 2.2,
    speed: 5.6,
    interval: 0.84,
    passive: {
      name: ['背對我試試', 'Backstabby Tabby', '背对我试试'],
      desc: [
        '從背後普攻必定暴擊，冷卻 3 秒。',
        'Basic attacks from behind always crit. 3s cooldown.',
        '从背后普攻必定暴击，冷却 3 秒。',
      ],
    },
    skills: [
      skill(
        ['喵到你背後', 'Blink Behind Mew', '喵到你背后'],
        [
          '瞬移到敵後，劃傷並緩速，刷新普攻。0.6 秒內可對該目標背襲。',
          'Blink behind a foe, scratch and slow them. Ready a basic attack and allow a backstab for 0.6s.',
          '瞬移到敌后，划伤并减速，刷新普攻。0.6 秒内可对该目标背袭。',
        ],
        'lock',
        7.6,
        0,
        6,
        35,
      ),
      skill(
        ['翻牆拆沙發', 'Wall Claw', '翻墙拆沙发'],
        [
          '撲向落點。翻過牆時額外加傷並破甲。',
          'Pounce on nearby foes. Vault a wall for extra damage and armor shred.',
          '扑向落点。翻过墙时额外加伤并破甲。',
        ],
        'dash',
        7.5,
        2.6,
        8.5,
        40,
      ),
      skill(
        ['三撓一收工', 'Three Claws and a Cut', '三挠一收工'],
        [
          '穿梭目標三次後斬擊收尾，敵人傷得越重，尾刀越痛。',
          'Dash through a foe three times, then finish with a slash that scales with missing health.',
          '穿梭目标三次后斩击收尾，敌人伤得越重，尾刀越痛。',
        ],
        'lock',
        6,
        0,
        29,
        75,
      ),
    ],
  },
  basic(c, v, amount) {
    const u = c.self
    const ambush = u.state.catMarked === v.id && u.state.catWindow > c.now
    if (u.state.catNext > c.now || (!ambush && dot(dir(v, u), v.dir) >= -0.45)) return amount
    u.state.catNext = c.now + 3
    c.fx('cat-backstab', u, 1, v)
    return Math.max(amount, u.stats.ad * u.stats.critDamage)
  },
  cast(c) {
    const { self: u, slot, aim, target } = c
    const { radius } = cat.hero.skills[slot]
    if (slot === 1) {
      const start = pos(u),
        obstacles = [...c.arena.rocks, ...c.world.walls]
      c.fx('cat-vault', u, 1, aim)
      c.dash(u, aim, 0.3, true, () => {
        const vaulted = obstacles.some((w) => inPath(start, u, w, w.r))
        c.fx(vaulted ? 'cat-ambush' : 'cat-pounce', u, radius)
        for (const v of c.enemies(u, radius)) {
          if (vaulted) c.buff(v, 'shred', 2, 0.25)
          c.damage(v, power(u, vaulted ? 135 : 80, 0.8), { tag: 'cat-pounce' })
        }
      })
    } else if (target && slot === 0) {
      const behind = add(target, target.dir, -(target.r + u.r + 0.12))
      c.fx('cat-shadow', u, 0.8, behind)
      c.move(u, behind, true)
      u.attackCd = 0
      if (dot(dir(target, u), target.dir) < -0.45) {
        u.state.catMarked = target.id
        u.state.catWindow = c.now + 0.6
      }
      c.damage(target, power(u, 75, 0.7), { tag: 'cat-shadow' })
      c.buff(target, 'slow', 0.85, 0.35)
    } else if (target) {
      const axis = dir(u, target)
      const slash = (i: number) => {
        if (
          interrupted(c) ||
          target.hp <= 0 ||
          dist(u, target) > 7 ||
          active(c, target, 'untargetable') ||
          active(c, target, 'stasis')
        )
          return
        const last = i === 3
        const end = last
          ? add(target, target.dir, -1.5)
          : add(target, rotate(axis, (i * 2 * Math.PI) / 3), 1.6)
        c.fx(last ? 'cat-finish' : 'cat-snow', u, 1, end)
        c.dash(u, end, 0.1, true, () => {
          if (dist(u, target) > 3 || !c.enemies(u, 3).includes(target)) return
          const missing = 1 - target.hp / target.stats.hp
          c.damage(target, last ? power(u, 115, 0.65) * (1 + missing) : power(u, 43, 0.26), {
            tag: last ? 'cat-finish' : 'cat-snow',
          })
          if (!last) c.after(0.15, () => slash(i + 1))
        })
      }
      slash(0)
    }
  },
}

const powder: Kit = {
  hero: {
    id: 'powder',
    name: ['奶粉', 'Milky Powder', '奶粉'],
    title: ['抱星力士', 'Star Wrestler', '抱星力士'],
    lanes: ['clash'],
    role: 'tank',
    color: '#fc9c78',
    hp: 1550,
    ad: 86,
    armor: 54,
    mr: 40,
    range: 2.35,
    speed: 5.1,
    interval: 1.08,
    passive: {
      name: ['叉腰你就軟', 'Hands on Hips, DPS Dips', '叉腰你就软'],
      desc: [
        '挨打時叉腰，附近敵人傷害降低 20%，持續 2 秒。冷卻 8 秒。',
        'When hit, strike a pose. Nearby foes deal 20% less damage for 2s. 8s cooldown.',
        '挨打时叉腰，附近敌人伤害降低 20%，持续 2 秒。冷却 8 秒。',
      ],
    },
    skills: [
      skill(
        ['你不來我飛', 'Get Over Here-ish', '你不来我飞'],
        [
          '拉回首名敵人。沒套中？沿繩飛去！',
          'Reel in the first foe. Miss and ride the rope instead!',
          '拉回首名敌人。没套中？沿绳飞去！',
        ],
        'line',
        8,
        0.65,
        8,
        40,
      ),
      skill(
        ['背摔免排隊', 'Suplex Express', '背摔免排队'],
        [
          '免控並把敵人摔到背後，震暈落點周圍敵人。',
          'Ignore control and suplex a foe behind you, stunning the landing area.',
          '免控并把敌人摔到背后，震晕落点周围敌人。',
        ],
        'lock',
        3,
        2.4,
        10,
        50,
      ),
      skill(
        ['吸成一團摔', 'Dumpling Dunk', '吸成一团摔'],
        [
          '牽引附近敵人，蓄力後重摔擊飛。',
          'Draw nearby foes into orbit, then slam them skyward after a delay.',
          '牵引附近敌人，蓄力后重摔击飞。',
        ],
        'self',
        0,
        4.6,
        30,
        75,
      ),
    ],
  },
  struck(c) {
    const u = c.self
    if (u.state.powderNext > c.now) return
    u.state.powderNext = c.now + 8
    c.fx('powder-pose', u, 4)
    for (const v of c.enemies(u, 4)) c.buff(v, 'weaken', 2, 0.2)
  },
  cast(c) {
    const { self: u, slot, target, direction } = c
    const { range, radius } = powder.hero.skills[slot]
    if (slot === 0) {
      const end = add(u, direction, range)
      const v = pathEnemies(c, u, end, radius).sort((a, b) => dist(u, a) - dist(u, b))[0]
      c.fx('powder-lasso', u, radius, v ?? end)
      if (!v) {
        c.dash(u, end, 0.4, true)
        return
      }
      c.damage(v, power(u, 85, 0.75), { tag: 'powder-lasso' })
      if (movable(c, v)) {
        c.buff(v, 'stun', 0.4)
        c.dash(v, toward(u, v, u.r + v.r), 0.25, true)
      }
    } else if (slot === 1 && target) {
      c.buff(u, 'immune', 0.85)
      const landing = add(u, dir(u, target), -2.2)
      const slam = () => {
        c.fx('powder-suplex', target, radius)
        for (const v of c.enemies(target, radius)) {
          c.damage(v, power(u, 110, 0.8), { tag: 'powder-suplex' })
          c.buff(v, 'stun', 0.7)
        }
      }
      if (movable(c, target)) {
        c.buff(target, 'airborne', 0.35)
        c.fx('powder-grip', target, 0.85, landing)
        c.dash(target, landing, 0.3, true, slam)
      } else slam()
    } else if (slot === 2) {
      const center = pos(u)
      c.zone('powder-sunset', center, radius, 0.75, 1, () => {
        for (const v of c.enemies(center, radius)) {
          if (movable(c, v)) c.dash(v, toward(v, center, 2.6), 0.25)
        }
      })
      c.after(0.75, () => {
        if (interrupted(c)) return
        c.fx('powder-slam', center, radius)
        for (const v of c.enemies(center, radius)) {
          c.damage(v, power(u, 200, 1) + 0.045 * u.stats.hp, { tag: 'powder-slam' })
          c.buff(v, 'airborne', 0.9)
        }
      })
    }
  },
}

const bean: Kit = {
  hero: {
    id: 'bean',
    name: ['奶豆', 'Milky Bean', '奶豆'],
    title: ['沙丘彈珠', 'Dune Marble', '沙丘弹珠'],
    lanes: ['clash'],
    role: 'tank',
    color: '#e8bc65',
    hp: 1630,
    ad: 78,
    armor: 60,
    mr: 43,
    range: 2.1,
    speed: 5,
    interval: 1.12,
    passive: {
      name: ['腿短要助跑', 'Tiny Legs, Turbo', '腿短要助跑'],
      desc: [
        '連跑 1.5 秒後加速 22%，停下就得重跑。',
        'Run for 1.5s to gain 22% speed. Keep those little feet moving!',
        '连跑 1.5 秒后加速 22%，停下就得重跑。',
      ],
    },
    skills: [
      skill(
        ['卡腳塞起飛', 'Trip and Launch', '卡脚塞起飞'],
        [
          '化身滾石，免控衝鋒並擊飛沿途敵人。',
          'Roll with control immunity, launching each foe in your path.',
          '化身滚石，免控冲锋并击飞沿途敌人。',
        ],
        'dash',
        8,
        1.25,
        8,
        40,
      ),
      skill(
        ['豆皮防撞墊', 'Beanbag Bumper', '豆皮防撞垫'],
        [
          '套上 3 秒護盾，震傷並緩速附近敵人。',
          'Wrap up in a 3s shield. The shock wave hurts and slows nearby foes.',
          '套上 3 秒护盾，震伤并减速附近敌人。',
        ],
        'self',
        0,
        3,
        10,
        45,
      ),
      skill(
        ['彈彈完蛋', 'Bounce, Bounce, Bye', '弹弹完蛋'],
        [
          '連彈三次，前兩跳緩速，最後一跳大範圍擊飛。',
          'Bounce three times. Slow twice, then launch foes in a wide splash.',
          '连弹三次，前两跳减速，最后一跳大范围击飞。',
        ],
        'area',
        10,
        3.6,
        28,
        70,
      ),
    ],
  },
  tick(c) {
    const u = c.self
    u.state.beanRun = u.moving ? Math.min(1.5, (u.state.beanRun || 0) + c.dt) : 0
    if (u.state.beanRun >= 1.5) c.buff(u, 'haste', 0.15, 0.22)
  },
  cast(c) {
    const { self: u, slot, aim } = c
    const { radius: area } = bean.hero.skills[slot]
    if (slot === 0) {
      const hit = new Set<number>()
      let prev = pos(u)
      const sweep = () => {
        for (const v of pathEnemies(c, prev, u, area)) {
          if (hit.has(v.id)) continue
          hit.add(v.id)
          c.damage(v, power(u, 100, 0.85), { tag: 'bean-roll' })
          c.buff(v, 'airborne', 0.75)
        }
        prev = pos(u)
      }
      c.buff(u, 'immune', 0.65)
      c.fx('bean-roll', u, area, aim)
      c.dash(u, aim, 0.6, false, sweep)
      for (let i = 1; i < 12; i++) c.after(i * 0.05, sweep)
    } else if (slot === 1) {
      c.shield(u, 70 + 0.12 * u.stats.hp, 3)
      c.fx('bean-shell', u, area)
      for (const v of c.enemies(u, area)) {
        c.damage(v, power(u, 55, 0.45), { tag: 'bean-shell' })
        c.buff(v, 'slow', 1.4, 0.35)
      }
    } else {
      const start = pos(u),
        step = sub(aim, start)
      const bounce = (i: number) => {
        if (interrupted(c)) return
        const last = i === 3,
          radius = last ? area : 2.6
        const end = add(start, step, i / 3)
        c.zone('bean-dune', end, radius, 0.3, 1, () => {})
        c.dash(u, end, 0.3, true, () => {
          c.fx(last ? 'bean-wave' : 'bean-bounce', u, radius)
          for (const v of c.enemies(u, radius)) {
            c.damage(v, last ? power(u, 135, 0.7) : power(u, 60, 0.3), { tag: 'bean-wave' })
            if (last) c.buff(v, 'airborne', 1)
            else c.buff(v, 'slow', 0.75, 0.4)
          }
          if (!last) c.after(0.1, () => bounce(i + 1))
        })
      }
      bounce(1)
    }
  },
}

// One beat per attack or cast, even when a sweep catches several targets.
function beat(c: Context, v: Unit) {
  const u = c.self,
    s = u.state
  if (u.hero !== 'sigma') return 0
  // Count ticks so floating-point rounding never drops a beat exactly on the boundary.
  const gap = Math.round((c.now - s.sigmaAt) / c.dt)
  if (gap < 8) return 0
  s.sigmaAt = c.now
  s.sigmaBeats = gap <= 32 ? s.sigmaBeats + 1 : 1
  if (s.sigmaBeats < 3) return 0
  s.sigmaBeats = 0
  u.cd[1] = Math.max(0, u.cd[1] - 3)
  c.fx('sigma-beat', v, 1.6)
  return power(u, 50, 0.5)
}

const sigma: Kit = {
  hero: {
    id: 'sigma',
    name: ['西格瑪奶蛙', 'Sigma Frog', '西格玛奶蛙'],
    title: ['明日債主', 'Time Collector', '明日债主'],
    lanes: ['clash', 'jungle'],
    role: 'fighter',
    color: '#889bff',
    hp: 1300,
    ad: 98,
    armor: 40,
    mr: 33,
    range: 2.4,
    speed: 5.45,
    interval: 0.9,
    passive: {
      name: ['第三拍偷三秒', 'Three-Second Heist', '第三拍偷三秒'],
      desc: [
        '每隔 0.4 至 1.6 秒命中一次，第三拍加傷並縮短第二招冷卻 3 秒。',
        'Land hits 0.4–1.6s apart. Beat three deals extra damage and cuts the second skill’s cooldown by 3s.',
        '每隔 0.4 至 1.6 秒命中一次，第三拍加伤并缩短二技能冷却 3 秒。',
      ],
    },
    skills: [
      skill(
        ['過肩退貨拳', 'Return to Sender', '过肩退货拳'],
        [
          '翻過敵人肩頭，回身重拳將其推向起點。',
          'Vault a foe and punch them back toward your starting spot.',
          '翻过敌人肩头，回身重拳将其推向起点。',
        ],
        'lock',
        5.5,
        0,
        6,
        40,
      ),
      skill(
        ['逆時針切披薩', 'Quarter-Past Slash', '逆时针切披萨'],
        [
          '繞指定敵人逆時針瞬移四分之一圈，切過沿途敵人。',
          'Blink a quarter turn counterclockwise around a foe. Slash enemies along the way.',
          '绕指定敌人逆时针瞬移四分之一圈，切过沿途敌人。',
        ],
        'lock',
        5,
        1.4,
        7.5,
        40,
      ),
      skill(
        ['你沒卡我按的', 'Lag on Purpose', '你没卡我按的'],
        [
          '時域先緩速，1.2 秒後凍結敵人。期間挨打，反擊加傷並獲得護盾。',
          'Slow a field, then freeze it after 1.2s. Take a hit during the windup for bonus damage and a shield.',
          '时域先减速，1.2 秒后冻结敌人。期间挨打，反击加伤并获得护盾。',
        ],
        'area',
        5.5,
        4,
        32,
        80,
      ),
    ],
  },
  basic(c, v, damage) {
    return damage + beat(c, v)
  },
  cast(c) {
    const { self: u, slot, target, aim } = c
    const { radius } = sigma.hero.skills[slot]
    const start = pos(u)
    if (slot === 0 && target) {
      const end = add(target, dir(u, target), 1.5)
      c.fx('sigma-vault', u, 1, end)
      c.dash(u, end, 0.2, true, () => {
        if (dist(u, target) > 3 || !c.enemies(u, 3).includes(target)) return
        c.damage(target, power(u, 100, 0.95) + beat(c, target), { tag: 'sigma-cross' })
        if (movable(c, target)) c.move(target, toward(target, start, 1.6))
        c.fx('sigma-cross', u, 1, target)
      })
    } else if (slot === 1 && target) {
      // +Z is south. Cap the orbit so the pivot stays within blade reach.
      const end = add(target, rotate(dir(target, u), -Math.PI / 2), Math.min(dist(u, target), 1.9))
      c.move(u, end, true)
      c.fx('sigma-step', start, radius, u)
      for (const v of pathEnemies(c, start, u, radius))
        c.damage(v, power(u, 75, 0.75) + beat(c, v), { tag: 'sigma-step' })
    } else if (slot === 2) {
      const previousHit = u.lastHitAt
      c.zone('sigma-clock', aim, radius, 1.2, 0.2, (z) => {
        for (const v of c.enemies(z, z.r)) c.buff(v, 'slow', 0.3, 0.5)
      })
      c.after(1.2, () => {
        const counter = u.lastHitAt > previousHit
        if (counter) c.shield(u, power(u, 90, 0.9), 2)
        c.fx(counter ? 'sigma-rewind' : 'sigma-freeze', aim, radius)
        for (const v of c.enemies(aim, radius)) {
          c.damage(v, power(u, counter ? 290 : 185, 1.1) + beat(c, v), { tag: 'sigma-freeze' })
          c.buff(v, 'stun', 1.1)
        }
      })
    }
  },
}

const dog: Kit = {
  hero: {
    id: 'dog',
    name: ['奶狗', 'Milky Dog', '奶狗'],
    title: ['順風信差', 'Tailwind Courier', '顺风信差'],
    lanes: ['jungle'],
    role: 'fighter',
    color: '#eea14b',
    hp: 1410,
    ad: 92,
    armor: 43,
    mr: 35,
    range: 2.3,
    speed: 5.45,
    interval: 0.9,
    passive: {
      name: ['第三口回甘', 'Bite Three, Heal Free', '第三口回甘'],
      desc: [
        '連續普攻同一目標，每第三口加傷並回血。',
        'Keep biting the same target. Every third bite hits harder and heals you.',
        '连续普攻同一目标，每第三口加伤并回血。',
      ],
    },
    skills: [
      skill(
        ['草裡有狗味', 'Sniff & Sprint', '草里有狗味'],
        [
          '加速 3 秒，嗅出附近草叢中及隱身的敵人。',
          'Speed up for 3s and sniff out nearby enemies, even in brush or stealth.',
          '加速 3 秒，嗅出附近草丛中及隐身的敌人。',
        ],
        'self',
        0,
        10,
        9,
        35,
      ),
      skill(
        ['飛撲拆包裝', 'Pounce & Unwrap', '飞扑拆包装'],
        [
          '撲向落點，撕裂附近敵人 30% 防禦，持續 3 秒。',
          'Pounce and tear through 30% of nearby foes’ defenses for 3s.',
          '扑向落点，撕裂附近敌人 30% 防御，持续 3 秒。',
        ],
        'dash',
        6,
        2.7,
        6.5,
        40,
      ),
      skill(
        ['追尾請簽收', 'Signed, Sealed, Stunned', '追尾请签收'],
        [
          '標記遠敵並追蹤衝鋒，撞暈收件人。定身可中斷。',
          'Mark a distant foe and home in to deliver a stun. Roots stop delivery.',
          '标记远敌并追踪冲锋，撞晕收件人。定身可中断。',
        ],
        'lock',
        21,
        0,
        31,
        75,
      ),
    ],
  },
  basic(c, v, damage) {
    const u = c.self,
      s = u.state
    s.dogBites = s.dogPrey === v.id ? s.dogBites + 1 : 1
    s.dogPrey = v.id
    if (s.dogBites < 3) return damage
    s.dogBites = 0
    c.fx('dog-bite', v, 1.3)
    c.heal(u, power(u, 35, 0.28))
    return damage + power(u, 40, 0.45)
  },
  cast(c) {
    const { self: u, slot, aim, target } = c
    const { radius } = dog.hero.skills[slot]
    if (slot === 0) {
      c.buff(u, 'haste', 3, 0.35)
      c.fx('dog-scent', u, radius)
      for (const v of c.enemies(u, radius)) c.buff(v, 'reveal', 3)
    } else if (slot === 1) {
      c.fx('dog-pounce', u, 1, aim)
      c.dash(u, aim, 0.25, true, () => {
        c.fx('dog-tear', u, radius)
        for (const v of c.enemies(u, radius)) {
          c.buff(v, 'shred', 3, 0.3)
          c.damage(v, power(u, 105, 0.9), { tag: 'dog-tear' })
        }
      })
    } else if (target) {
      c.buff(target, 'reveal', 2)
      c.fx('dog-address', target, 1.5)
      const deadline = c.now + 2
      const chase = () => {
        if (
          interrupted(c) ||
          active(c, u, 'root') ||
          c.now > deadline ||
          target.hp <= 0 ||
          active(c, target, 'untargetable') ||
          active(c, target, 'stasis')
        )
          return
        if (dist(u, target) <= u.r + target.r + 0.5) {
          c.fx('dog-deliver', target, 2)
          c.damage(target, power(u, 240, 1.2), { tag: 'dog-deliver' })
          c.buff(target, 'stun', 1)
          return
        }
        c.fx('dog-gust', u, 1, toward(u, target, 2.2))
        c.dash(u, toward(u, target, 2.2), 0.1, true, chase)
      }
      c.after(0.25, chase)
    }
  },
}

/** A short brush grace period lets her attack on the first step out of cover.
 * Repeated attacks while standing in one patch do not re-arm the ambush. */
// Short cuts excel at single targets and camps. A wave can screen a carry.
const veilScale = (v: Unit) => (v.team === 2 || v.hero ? 1 : 0.45)

const veil: Kit = {
  hero: {
    id: 'veil',
    name: ['奶皮子', 'Milky Veil', '奶皮子'],
    title: ['一線封喉', 'On a Knife Edge', '一线封喉'],
    lanes: ['jungle'],
    role: 'assassin',
    color: '#70e8ff',
    hp: 1000,
    ad: 115,
    armor: 26,
    mr: 25,
    range: 2.6,
    speed: 5.8,
    interval: 0.82,
    passive: {
      name: ['一刀開兩衩', 'Two-for-One Rip', '一刀开两衩'],
      desc: [
        '施招後 3 秒內或出草瞬間，下次普攻追加物傷、削弱雙防 22% 並加速 30%。草叢伏擊冷卻 4 秒。',
        'Cast a skill or emerge from brush to prime one basic attack. Deal bonus damage, shred 22% defenses and gain 30% speed. Skill window 3s, brush cooldown 4s.',
        '施招后 3 秒内或出草瞬间，下次普攻追加物伤、削弱双防 22% 并加速 30%。草丛伏击冷却 4 秒。',
      ],
    },
    skills: [
      skill(
        ['穿牆改褲長', 'Hem Through Walls', '穿墙改裤长'],
        [
          '高速越牆，斬擊途經的所有敵人，落地刷新普攻。',
          'Dash through walls, cutting every enemy on the path. Ready a basic attack on landing.',
          '高速越墙，斩击途经的所有敌人，落地刷新普攻。',
        ],
        'dash',
        7.8,
        0.78,
        9.5,
        50,
      ),
      skill(
        ['落單加一鞭', 'Single Tail Surcharge', '落单加一鞭'],
        [
          '蓄勢 0.25 秒後抽擊，減速 50% 持續 1 秒。首個目標 4 米內若無其隊友英雄，加傷 30%。穿透後傷害減半。',
          'Snap after 0.25s, slowing by 50% for 1s. The first target takes 30% more if no allied hero is within 4m. Further hits deal half damage.',
          '蓄势 0.25 秒后抽击，减速 50% 持续 1 秒。首个目标 4 米内若无其队友英雄，加伤 30%。穿透后伤害减半。',
        ],
        'line',
        6.4,
        0.64,
        8.5,
        50,
      ),
      skill(
        ['交叉剪到見骨', 'Cross My Shears', '交叉剪到见骨'],
        [
          '薄如一線，短暫無法被選中，交叉雙斬，末擊追加已損生命傷害。現身時加速，斬殺英雄刷新「穿牆改褲長」。',
          'Vanish and cross-cut twice. The last cut scales with missing health. Emerge with a speed burst. A takedown with the finisher resets Hem Through Walls.',
          '薄如一线，短暂无法被选中，交叉双斩，末击追加已损生命伤害。现身时加速，斩杀英雄刷新「穿墙改裤长」。',
        ],
        'lock',
        6.7,
        0,
        38,
        75,
      ),
    ],
  },
  tick(c) {
    const u = c.self,
      s = u.state
    const concealed = inBrush(c.arena, u) >= 0
    if (concealed && !s.veilInside && !(s.veilBrushCd > c.now)) s.veilAmbush = 1
    if (!concealed && s.veilInside && s.veilAmbush) {
      s.veilReady = Math.max(s.veilReady || 0, c.now + 0.85)
      s.veilAmbush = 0
    }
    s.veilInside = Number(concealed)
  },
  basic(c, v, damage) {
    const u = c.self,
      s = u.state
    if (!(s.veilReady > c.now || s.veilAmbush)) return damage
    s.veilReady = 0
    s.veilAmbush = 0
    s.veilBrushCd = c.now + 4
    c.buff(v, 'shred', 1.75, 0.22)
    c.buff(u, 'haste', 1.25, 0.3)
    c.fx('veil-tear', u, 0.7, v)
    return damage + power(u, 54, 0.74)
  },
  cast(c) {
    const { self: u, slot, aim, direction, target } = c
    const from = pos(u),
      skill = veil.hero.skills[slot]
    if (!c.echo) u.state.veilReady = c.now + 3
    if (slot === 0) {
      c.fx('veil-dart', from, skill.radius, aim)
      c.dash(u, aim, 0.2, true, () => {
        u.attackCd = 0
        for (const v of pathEnemies(c, from, u, skill.radius))
          c.damage(v, power(u, 74, 0.91) * veilScale(v), { tag: 'veil-dart' })
      })
    } else if (slot === 1) {
      const tip = add(from, direction, skill.range)
      c.fx('veil-warning', from, skill.radius, tip)
      c.after(0.25, () => {
        if (interrupted(c)) return
        c.fx('veil-whip', from, skill.radius, tip)
        const targets = pathEnemies(c, from, tip, skill.radius).sort(
          (a, b) => dist(a, from) - dist(b, from) || a.id - b.id,
        )
        for (const [i, v] of targets.entries()) {
          const alone = !c.world.roster.some(
            (w) => w !== v && w.team === v.team && w.hp > 0 && dist(v, w) <= 4,
          )
          c.buff(v, 'slow', 1, 0.5)
          c.damage(v, power(u, 112, 1.2) * (i ? 0.5 : alone ? 1.3 : 1) * veilScale(v), { tag: 'veil-whip' })
        }
      })
    } else if (target) {
      // Cross the original aim point. A blink, dive or stasis can dodge the
      // second stroke. Never follow a teleport back across the map.
      const pivot = pos(target),
        axis = dist(from, pivot) > 0.01 ? dir(from, pivot) : direction
      const side = rotate(axis, Math.PI / 2)
      const first = add(pivot, axis, 1.55),
        enter = add(pivot, side, -1.65),
        exit = add(pivot, side, 1.65)
      const inReach = () => dist(target, pivot) <= 2.7 && c.enemies(pivot, 2.7).includes(target)
      let finished = false
      c.buff(u, 'untargetable', 0.45)
      c.fx('veil-fade', from, 1.35)
      c.fx('veil-cross', from, 1, first)
      c.dash(u, first, 0.15, true, () => {
        if (inReach()) {
          c.damage(target, power(u, 82, 0.7), { tag: 'veil-cross' })
          finished = target.hp <= 0
        }
        c.move(u, enter, true)
        c.fx('veil-execute', enter, 1, exit)
        c.dash(u, exit, 0.2, true, () => {
          c.buff(u, 'haste', 1.5, 0.42)
          if (inReach()) {
            const missing = Math.max(0, target.stats.hp - target.hp)
            const finisher = power(u, 134, 0.92) + Math.min(missing * 0.22, target.team === 2 ? 350 : 850)
            c.damage(target, finisher, { tag: 'veil-execute' })
            finished = target.hp <= 0
          }
          if (!c.echo && finished && target.kind === 'hero') u.cd[0] = 0
          c.fx('veil-return', u, 1.2)
        })
      })
    }
  },
}

export const fighters: KitGroup = { frog, cat, powder, bean, sigma, dog, veil, mai }
