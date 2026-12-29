import { income } from './boost.ts'
import { closeRecast, type Cast, type Context, type Kit, type KitGroup } from './kit.ts'
import { inRiver } from './maps.ts'
import { add, dir, dist, dot, pos, rotate, sub } from './math.ts'
import type { Unit, Vec } from './types.ts'

// Round ends let targets on the tip of the skill still be hit.
function line(c: Context, from: Vec, direction: Vec, range: number, width: number) {
  return c.enemies(add(from, direction, range / 2), range / 2 + width).filter(t => {
    const along = Math.max(0, Math.min(range, dot(sub(t, from), direction)))
    return dist(t, add(from, direction, along)) <= width + t.r
  })
}

function fan(c: Cast, kit: Kit, tag: string, count: number) {
  const { self, slot, direction } = c
  const { range, radius } = kit.hero.skills[slot]
  for (let i = 0; i < count; i++) {
    const ray = rotate(direction, radius * (2 * i / (count - 1) - 1))
    c.fx(tag, self, .25, add(self, ray, range))
  }
  return c.enemies(self, range).filter(t => dot(dir(self, t), direction) >= Math.cos(radius))
}

const mouse: Kit = {
  hero: {
    id: 'mouse', name: ['奶鼠', 'Milky Mouse', '奶鼠'], title: ['金庫常客', 'Vault Regular', '金库常客'],
    lanes: ['farm'], role: 'marksman', color: '#ffc550',
    hp: 1110, ad: 89, armor: 31, mr: 28, range: 7.3, speed: 5.15, interval: .97,
    passive: {
      name: ['全隊鼠友價', 'Friends & Rodents', '全队鼠友价'],
      desc: ['擊殺英雄多賺 45 金，助攻多賺 25 金。全隊購物享折扣。', 'Earn 45 extra gold per hero kill or 25 per assist. The whole team gets a shop discount.', '击杀英雄多赚 45 金，助攻多赚 25 金。全队购物享折扣。'],
    },
    skills: [
      {
        name: ['零錢甩你臉', 'Pocket Shotgun', '零钱甩你脸'],
        desc: ['扇形撒出硬幣，正中間多造成 30% 傷害。', 'Spray coins in a fan. The center deals 30% more damage.', '扇形撒出硬币，正中间多造成 30% 伤害。'],
        aim: 'cone', range: 8.5, radius: .52, cd: 5, cost: 35,
      },
      {
        name: ['滑卡連環刷', 'Swipe to Rapid-Fire', '滑卡连环刷'],
        desc: ['滑向指定處，立即可普攻，攻速提高 40%，持續 2 秒。', 'Slide to the spot, ready a basic attack and gain 40% attack speed for 2s.', '滑向指定处，立即可普攻，攻速提高 40%，持续 2 秒。'],
        aim: 'dash', range: 4.4, radius: .7, cd: 8, cost: 40,
      },
      {
        name: ['六期越繳越多', 'Six Easy Painments', '六期越缴越多'],
        desc: ['降下六波金幣雨，每波傷害遞增並減速 25%。', 'Rain down six showers of coins. Each deals more damage and slows by 25%.', '降下六波金币雨，每波伤害递增并减速 25%。'],
        aim: 'area', range: 9, radius: 3.7, cd: 28, cost: 75,
      },
    ],
  },
  kill(c, victim, assist) {
    if (victim.kind !== 'hero') return
    income(c.self, assist ? 25 : 45)
    c.fx('mouse-dividend', c.self, 1)
  },
  cast(c) {
    const { self, aim, slot } = c
    const power = self.stats.ad
    if (slot === 0) {
      for (const t of fan(c, mouse, 'mouse-coin', 5)) {
        const center = dot(dir(self, t), c.direction) >= Math.cos(.13)
        c.damage(t, (69 + 5 * self.level + .84 * power) * (center ? 1.3 : 1), { tag: 'mouse-coin' })
      }
    } else if (slot === 1) {
      c.fx('mouse-wave', self, .7, aim)
      c.dash(self, aim, .18)
      self.attackCd = 0
      c.buff(self, 'frenzy', 2, .4)
    } else {
      let wave = 0
      c.zone('mouse-rain', aim, mouse.hero.skills[2].radius, 2.8, .5, z => {
        const payout = (32 + 2 * self.level + .16 * power) * (1 + .15 * wave++)
        c.fx('mouse-coins', z, z.r)
        for (const t of c.enemies(z, z.r)) {
          c.buff(t, 'slow', .65, .25)
          c.damage(t, payout, { tag: 'mouse-rain' })
        }
      })
    }
  },
}

const fish: Kit = {
  hero: {
    id: 'fish', name: ['奶魚', 'Milky Fish', '奶鱼'], title: ['逆流歌姬', 'Upstream Diva', '逆流歌姬'],
    lanes: ['farm', 'mid'], role: 'marksman', color: '#58dfff', magic: true,
    hp: 1080, ad: 80, armor: 28, mr: 32, range: 7.3, speed: 5.1, interval: .93,
    passive: {
      name: ['河道飆魚仔', 'Fast and Fishious', '河道飙鱼仔'],
      desc: ['河道內移速提高 25%。普攻附加隨法強成長的魔法傷害。', 'Swim 25% faster in the river. Basic attacks deal bonus magic damage based on AP.', '河道内移速提高 25%。普攻附加随法强成长的魔法伤害。'],
    },
    skills: [
      {
        name: ['口水連發器', 'Spitfire Sprinkler', '口水连发器'],
        desc: ['射出穿透水箭。接下來 4 秒攻速提高 50%，普攻附加魔法傷害。', 'Fire a piercing water arrow. Gain 50% attack speed and extra magic damage on attacks for 4s.', '射出穿透水箭。接下来 4 秒攻速提高 50%，普攻附加魔法伤害。'],
        aim: 'line', range: 9, radius: .65, cd: 8, cost: 40,
      },
      {
        name: ['已讀潛水中', 'Dive on Read', '已读潜水中'],
        desc: ['潛入水中 1 秒，無法被選中，移速提高 40%。', 'Dive for 1s, becoming untargetable and moving 40% faster.', '潜入水中 1 秒，无法被选中，移速提高 40%。'],
        aim: 'self', range: 0, radius: 1, cd: 11, cost: 50,
      },
      {
        name: ['神奈川急凍浪', 'Kanagawa Cold Snap', '神奈川急冻浪'],
        desc: ['冰潮使範圍內敵人減速 45%，0.9 秒後結冰，造成魔法傷害並暈眩 1.2 秒。', 'An icy tide slows by 45%. After 0.9s it freezes, dealing magic damage and stunning for 1.2s.', '冰潮使范围内敌人减速 45%，0.9 秒后结冰，造成魔法伤害并眩晕 1.2 秒。'],
        aim: 'area', range: 9, radius: 3.6, cd: 32, cost: 80,
      },
    ],
  },
  tick(c) {
    const haste = c.self.buffs.haste
    if (haste && haste.until > c.now && haste.value > .25) return
    if (inRiver(c.arena, c.self)) c.buff(c.self, 'haste', .15, .25)
  },
  basic(c, t, damage) {
    const { self, now } = c
    const jet = self.state.fishJet > now
    if (jet) c.fx('fish-arrow', self, .32, t)
    return damage + .18 * self.stats.ap + (jet ? 22 + 2 * self.level + .12 * self.stats.ap : 0)
  },
  cast(c) {
    const { self, aim, direction, slot } = c
    const { range, radius } = fish.hero.skills[slot]
    const power = self.stats.ap
    if (slot === 0) {
      c.fx('fish-arrow', self, radius, add(self, direction, range))
      for (const t of line(c, self, direction, range, radius)) {
        c.damage(t, 70 + 5 * self.level + .55 * power, { type: 'magic', tag: 'fish-arrow' })
      }
      c.buff(self, 'frenzy', 4, .5)
      self.state.fishJet = c.now + 4
    } else if (slot === 1) {
      c.fx('fish-dive', self, radius)
      c.buff(self, 'untargetable', 1)
      c.buff(self, 'haste', 1, .4)
    } else {
      const at = pos(aim)
      c.zone('fish-tide', at, radius, .9, .15, z => {
        for (const t of c.enemies(z, radius)) c.buff(t, 'slow', .3, .45)
      })
      c.after(.9, () => {
        c.fx('fish-freeze', at, radius)
        for (const t of c.enemies(at, radius)) {
          c.buff(t, 'stun', 1.2)
          c.damage(t, 210 + 16 * self.level + 1.1 * power, { type: 'magic', tag: 'fish-freeze' })
        }
      })
    }
  },
}

// Keep the engine's haste-adjusted cooldown running behind a short recast window.
// A copied spell never borrows or replaces the copying hero's cooldown.
function openRecast(c: Cast, window: number, delay: number) {
  if (c.echo) return
  const { self, slot, now } = c
  self.state['recastUntil' + slot] = now + window
  self.state['readyAt' + slot] = now + self.cd[slot]
  self.cd[slot] = delay
}

const rabbit: Kit = {
  hero: {
    id: 'rabbit', name: ['奶兔', 'Milky Rabbit', '奶兔'], title: ['月宮快遞', 'Lunar Courier', '月宫快递'],
    lanes: ['farm', 'jungle'], role: 'marksman', color: '#ffaacc',
    hp: 1150, ad: 88, armor: 33, mr: 29, range: 7, speed: 5.4, interval: .89,
    passive: {
      name: ['落地補一槍', 'Hop, Drop & Pop', '落地补一枪'],
      desc: ['每次跳躍重置普攻，3 秒內下一擊加傷，對野怪加倍。', 'Each leap resets your attack. Your next hit within 3s deals bonus damage, doubled against monsters.', '每次跳跃重置普攻，3 秒内下一击加伤，对野怪加倍。'],
    },
    skills: [
      {
        name: ['兔脫兩次', 'Double Bunny Hop', '兔脱两次'],
        desc: ['跳過牆壁並閃避飛行道具，2.5 秒內可再跳一次。', 'Leap over walls and dodge incoming shots. Hop again within 2.5s.', '跳过墙壁并闪避飞行道具，2.5 秒内可再跳一次。'],
        aim: 'dash', range: 3.8, radius: .65, cd: 9, cost: 30,
      },
      {
        name: ['三件到付', 'Triple Parcel Post', '三件到付'],
        desc: ['向目標連射三發包裹，最後一發減速 35%，持續 1 秒。', 'Ship three parcels to one target. The last slows by 35% for 1s.', '向目标连射三发包裹，最后一发减速 35%，持续 1 秒。'],
        aim: 'lock', range: 8, radius: .45, cd: 6, cost: 40,
      },
      {
        name: ['三跳還能加單', 'Hop Till They Drop', '三跳还能加单'],
        desc: ['5 秒內可突進三次，每次強化下一擊並減速。擊殺或助攻補回一次突進。', 'Dash three times in 5s. Each primes a heavier, slowing attack. Takedowns restore a dash during the relay.', '5 秒内可突进三次，每次强化下一击并减速。击杀或助攻补回一次突进。'],
        aim: 'dash', range: 4.8, radius: .8, cd: 27, cost: 30,
      },
    ],
  },
  tick(c) {
    const s = c.self.state
    if (s.recastUntil0 <= c.now) closeRecast(c.self, 0, c.now)
    if (s.recastUntil2 <= c.now) closeRecast(c.self, 2, c.now)
  },
  kill(c, victim) {
    const s = c.self.state
    if (victim.kind === 'hero' && s.recastUntil2 > c.now) {
      s.rabbitDashes = Math.min(3, s.rabbitDashes + 1)
      c.self.cd[2] = 0
      c.fx('rabbit-refill', c.self, 1)
    }
  },
  basic(c, t, damage) {
    const { self, now } = c
    if (!(self.state.rabbitReady > now)) return damage
    self.state.rabbitReady = 0
    const relay = self.state.rabbitRelay
    if (relay) c.buff(t, 'slow', .8, .35)
    c.fx('rabbit-parcel', self, .45, t)
    const bonus = (relay ? 60 : 24) + self.level * 3 + self.stats.ad * (relay ? .6 : .3)
    return damage + bonus * (t.team === 2 ? 2 : 1)
  },
  cast(c) {
    const { self, slot, aim, now } = c
    const s = self.state
    if (slot === 1) {
      const range = rabbit.hero.skills[1].range
      const t = c.target ?? c.select(self, range)
      if (!t || t.team === self.team || t.kind === 'tower' || t.kind === 'crystal' || dist(self, t) > range + t.r) return
      const parcel = (last: boolean) => {
        if (t.hp <= 0 || dist(self, t) > range + 2 + t.r || (t.buffs.untargetable?.until ?? 0) > c.now) return
        c.projectile('rabbit-express', t, 23, () => {
          if (last) c.buff(t, 'slow', 1, .35)
          c.damage(t, 31 + self.level * 2 + self.stats.ad * .36, { tag: 'rabbit-express' })
        })
      }
      parcel(false)
      c.after(.15, () => parcel(false))
      c.after(.3, () => parcel(true))
      return
    }
    if (slot === 0) {
      if (!c.echo && s.recastUntil0 > now) closeRecast(self, 0, now)
      else openRecast(c, 2.5, .35)
      c.buff(self, 'untargetable', .2)
    } else if (!c.echo) {
      // Haste or a refund can finish the full cooldown before the window
      // closes. An exhausted relay then starts a new set of three dashes.
      if (!(s.recastUntil2 > now) || s.rabbitDashes <= 0) {
        openRecast(c, 5, .6)
        s.rabbitDashes = 3
      }
      // Even the last dash can earn a reset before the relay ends.
      self.cd[2] = --s.rabbitDashes > 0 ? .6 : Math.max(0, s.readyAt2 - now)
    }
    c.fx(slot === 0 ? 'rabbit-hop' : 'rabbit-relay', self, .8, aim)
    c.dash(self, aim, .2, true)
    self.attackCd = 0
    s.rabbitReady = now + 3
    s.rabbitRelay = Number(slot === 2)
  },
}

const rooster: Kit = {
  hero: {
    id: 'rooster', name: ['奶雞', 'Milky Rooster', '奶鸡'], title: ['破曉號手', 'Dawn Bugler', '破晓号手'],
    lanes: ['farm'], role: 'marksman', color: '#ff8151',
    hp: 1130, ad: 93, armor: 30, mr: 27, range: 7.55, speed: 5, interval: 1,
    passive: {
      name: ['第四響鬧鈴變形', 'Fourth Alarm Fluffs', '第四响闹铃变形'],
      desc: ['每第四次普攻爆開羽絨，對目標及附近敵人造成額外傷害。', 'Every fourth attack bursts into down, dealing extra damage to the target and nearby foes.', '每第四次普攻爆开羽绒，对目标及附近敌人造成额外伤害。'],
    },
    skills: [
      {
        name: ['撒毛扒你甲', 'Armor Plucker', '撒毛扒你甲'],
        desc: ['扇形齊射飛羽，命中後降低敵人雙防 18%，持續 2 秒。', 'Volley feathers in a fan. Hits strip 18% of both defenses for 2s.', '扇形齐射飞羽，命中后降低敌人双防 18%，持续 2 秒。'],
        aim: 'cone', range: 9, radius: .42, cd: 6, cost: 35,
      },
      {
        name: ['一扇兩散', 'Flap & Scram', '一扇两散'],
        desc: ['旋風震退身邊敵人，再向指定方向短距離滑翔。', 'Blast nearby enemies away with a cyclone and glide a short distance in the chosen direction.', '旋风震退身边敌人，再向指定方向短距离滑翔。'],
        aim: 'dash', range: 3.6, radius: 3.1, cd: 10, cost: 45,
      },
      {
        name: ['隔壁縣起床', 'Wake the Next County', '隔壁县起床'],
        desc: ['蓄力 0.75 秒，發出超遠穿透風刃，揭露沿途敵人 3 秒。', 'Wind up for 0.75s and send a piercing gust across the valley, revealing enemies hit for 3s.', '蓄力 0.75 秒，发出超远穿透风刃，揭露沿途敌人 3 秒。'],
        aim: 'line', range: 27, radius: 1.05, cd: 30, cost: 75,
      },
    ],
  },
  basic(c, t, damage) {
    const s = c.self.state
    s.roosterCount = ((s.roosterCount || 0) + 1) % 4
    if (s.roosterCount) return damage
    c.fx('rooster-down', t, 2)
    const bonus = 20 + 3 * c.self.level + .43 * c.self.stats.ad
    for (const other of c.enemies(t, 2)) {
      if (other.id !== t.id) c.damage(other, bonus, { tag: 'rooster-down', secondary: true })
    }
    return damage + bonus
  },
  cast(c) {
    const { self, slot, direction, aim } = c
    const { radius, range } = rooster.hero.skills[slot]
    const power = self.stats.ad
    if (slot === 0) {
      for (const t of fan(c, rooster, 'rooster-feather', 7)) {
        c.damage(t, 72 + 5 * self.level + .78 * power, { tag: 'rooster-feather' })
        c.buff(t, 'shred', 2, .18)
      }
    } else if (slot === 1) {
      c.fx('rooster-cyclone', self, radius)
      for (const t of c.enemies(self, radius)) {
        if (t.kind !== 'overlord' && t.kind !== 'tyrant' && !(t.buffs.immune && t.buffs.immune.until > c.now)) {
          c.dash(t, add(t, dir(self, t), 2.5), .25)
          c.buff(t, 'airborne', .35)
        }
        c.damage(t, 50 + 5 * self.level + .42 * power, { tag: 'rooster-cyclone' })
      }
      c.fx('rooster-glide', self, .8, aim)
      c.dash(self, aim, .35, true)
    } else {
      const from = pos(self)
      const end = add(from, direction, range)
      c.fx('rooster-warning', from, radius, end)
      c.after(.75, () => {
        c.fx('rooster-gust', from, radius, end)
        for (const t of line(c, from, direction, range, radius)) {
          c.buff(t, 'reveal', 3)
          c.damage(t, 220 + 17 * self.level + 1.35 * power, { tag: 'rooster-gust' })
        }
      })
    }
  },
}

// The dose belongs to the individual brewer. Fog cannot trigger another fog.
function dose(c: Context, t: Unit) {
  const { self, now } = c
  const stacks = 'soyDose' + self.id
  const until = 'soyUntil' + self.id
  t.state[stacks] = t.state[until] > now ? t.state[stacks] + 1 : 1
  t.state[until] = now + 4
  if (t.state[stacks] < 3) return
  t.state[stacks] = 0
  const nextPulse = 'soyFog' + self.id
  c.zone('soy-fog', pos(t), 2, 1.8, .5, z => {
    for (const foe of c.enemies(z, z.r)) {
      // Overlapping clouds from one cauldron expand its reach without multiplying damage.
      if (foe.state[nextPulse] > c.now) continue
      foe.state[nextPulse] = c.now + .5
      c.buff(foe, 'poison', .65)
      c.damage(foe, 14 + self.level + .08 * self.stats.ap, { type: 'magic', tag: 'soy-fog', secondary: true })
    }
  })
}

const soy: Kit = {
  hero: {
    id: 'soy', name: ['豆奶', 'Soy Milk', '豆奶'], title: ['一鍋宗師', 'Potent Potioneer', '一锅宗师'],
    lanes: ['mid'], role: 'mage', color: '#9ad55b', magic: true,
    hp: 1200, ad: 79, armor: 32, mr: 34, range: 6.4, speed: 5.1, interval: 1.07,
    passive: {
      name: ['三層限奶酶', 'Lactase Lockdown', '三层限奶酶'],
      desc: ['普攻及技能命中疊藥性，4 秒未命中消退。三層引爆毒霧，持續傷害附近敵人。', 'Attacks and skills add a dose. Doses lapse after 4s without a hit. Three release a cloud that poisons nearby foes.', '普攻及技能命中叠药性，4 秒未命中消退。三层引爆毒雾，持续伤害附近敌人。'],
    },
    skills: [
      {
        name: ['毒瓶請慢用', 'Slow Poison To Go', '毒瓶请慢用'],
        desc: ['藥瓶落地碎裂，造成魔法傷害並減速 35%，持續 1.5 秒。', 'Lob a vial that shatters on impact, dealing magic damage and slowing by 35% for 1.5s.', '药瓶落地碎裂，造成魔法伤害并减速 35%，持续 1.5 秒。'],
        aim: 'area', range: 8.7, radius: 2.5, cd: 5, cost: 35,
      },
      {
        name: ['滑一跤燙一排', 'Slip, Spill, Scald', '滑一跤烫一排'],
        desc: ['套上護盾滑向指定處，灑出的熱湯燙傷沿途敵人。', 'Gain a shield and skid to the spot, scalding enemies along the way.', '套上护盾滑向指定处，洒出的热汤烫伤沿途敌人。'],
        aim: 'dash', range: 4.5, radius: 1.35, cd: 9, cost: 45,
      },
      {
        name: ['自己人補外人吐', 'Soup or Consequences', '自己人补外人吐'],
        desc: ['熬煮一大鍋湯，4 秒內每半秒毒傷敵人並治療友軍。', 'Brew a huge pot for 4s. Every half second it poisons foes and heals allies.', '熬煮一大锅汤，4 秒内每半秒毒伤敌人并治疗友军。'],
        aim: 'area', range: 7.5, radius: 5.2, cd: 35, cost: 80,
      },
    ],
  },
  basic(c, t, damage) {
    dose(c, t)
    return damage
  },
  cast(c) {
    const { self, slot, aim } = c
    const { radius } = soy.hero.skills[slot]
    const power = self.stats.ap
    if (slot === 0) {
      const at = pos(aim)
      c.fx('soy-vial', self, .45, at)
      c.after(.35, () => {
        c.fx('soy-splash', at, radius)
        for (const t of c.enemies(at, radius)) {
          dose(c, t)
          c.buff(t, 'slow', 1.5, .35)
          c.damage(t, 110 + 8 * self.level + .77 * power, { type: 'magic', tag: 'soy-splash' })
        }
      })
    } else if (slot === 1) {
      const from = pos(self)
      c.shield(self, 92 + 7 * self.level + .55 * power, 2)
      c.fx('soy-slide', from, radius, aim)
      c.dash(self, aim, .25, false, () => {
        for (const t of line(c, from, dir(from, self), dist(from, self), radius)) {
          dose(c, t)
          c.damage(t, 65 + 5 * self.level + .45 * power, { type: 'magic', tag: 'soy-slide' })
        }
      })
    } else {
      c.zone('soy-cauldron', aim, radius, 4, .5, z => {
        for (const friend of c.allies(z, z.r)) c.heal(friend, 21 + 1.5 * self.level + .08 * power)
        for (const t of c.enemies(z, z.r)) {
          c.buff(t, 'poison', .65)
          dose(c, t)
          c.damage(t, 28 + self.level * 2 + .12 * power, { type: 'magic', tag: 'soy-cauldron' })
        }
      })
    }
  },
}

function decoy(c: Context) {
  const id = c.self.state.teaDecoy
  return c.world.units.find(u => u.id === id && u.hp > 0 && u.expires > c.now)
}

const tea: Kit = {
  hero: {
    id: 'tea', name: ['奶茶', 'Milk Tea', '奶茶'], title: ['泡影魔術師', 'Bubble Illusionist', '泡影魔术师'],
    lanes: ['mid'], role: 'mage', color: '#d69cff', magic: true,
    hp: 1110, ad: 78, armor: 29, mr: 32, range: 6.5, speed: 5.3, interval: 1.05,
    passive: {
      name: ['分身也要潑', 'Copy, Paste, Splash', '分身也要泼'],
      desc: ['分身同步施放「潑到慢半拍」，傷害減半。每次施放，每名敵人最多吃到一道分身的浪。', 'Clones mirror Splash and Lag at half damage. Only one mirrored wave can hit each enemy per cast.', '分身同步施放「泼到慢半拍」，伤害减半。每次施放，每名敌人最多吃到一道分身的浪。'],
    },
    skills: [
      {
        name: ['真假我換位', 'Trading Faces', '真假我换位'],
        desc: ['在指定處造出分身並短暫隱身。4 秒內再施放可與存活的分身換位。', 'Place a double and briefly vanish. Cast again within 4s to swap places while it lives.', '在指定处造出分身并短暂隐身。4 秒内再施放可与存活的分身换位。'],
        aim: 'area', range: 5.5, radius: .85, cd: 10, cost: 30,
      },
      {
        name: ['潑到慢半拍', 'Splash and Lag', '泼到慢半拍'],
        desc: ['潑出穿透敵人的波浪，造成魔法傷害並減速 40%，持續 1.5 秒。', 'Send a wave through enemies, dealing magic damage and slowing by 40% for 1.5s.', '泼出穿透敌人的波浪，造成魔法伤害并减速 40%，持续 1.5 秒。'],
        aim: 'line', range: 9.4, radius: 1.2, cd: 5, cost: 35,
      },
      {
        name: ['三個我全炸啦', 'Triple Trouble', '三个我全炸啦'],
        desc: ['三個分身包圍目標區。1.2 秒後存活分身爆開，重疊爆炸傷害降低。', 'Three doubles surround the spot. Survivors burst after 1.2s. Overlapping blasts deal reduced damage.', '三个分身包围目标区。1.2 秒后存活分身爆开，重叠爆炸伤害降低。'],
        aim: 'area', range: 8, radius: 3, cd: 30, cost: 75,
      },
    ],
  },
  tick(c) {
    if (c.self.state.recastUntil0 && (c.self.state.recastUntil0 <= c.now || !decoy(c))) {
      closeRecast(c.self, 0, c.now)
      delete c.self.state.teaDecoy
    }
  },
  cast(c) {
    const { self, slot, aim, direction } = c
    const { radius, range } = tea.hero.skills[slot]
    const power = self.stats.ap
    if (slot === 0) {
      const double = !c.echo && self.state.recastUntil0 > c.now && decoy(c)
      if (double) {
        const from = pos(self)
        c.fx('tea-swap', from, radius, double)
        c.move(self, pos(double), true)
        c.move(double, from, true)
        closeRecast(c.self, 0, c.now)
        delete self.state.teaDecoy
      } else {
        const clone = c.clone(aim, 4)
        c.fx('tea-double', clone, radius)
        c.buff(self, 'stealth', .65)
        if (!c.echo) {
          self.state.teaDecoy = clone.id
          openRecast(c, 4, .4)
        }
      }
    } else if (slot === 1) {
      const mirrored = new Set<number>()
      const wave = (source: Unit, heading: Vec) => {
        c.fx('tea-wave', source, radius, add(source, heading, range))
        for (const t of line(c, source, heading, range, radius)) {
          if (source !== self) {
            if (mirrored.has(t.id)) continue
            mirrored.add(t.id)
          }
          c.buff(t, 'slow', 1.5, .4)
          c.damage(t, (105 + 8 * self.level + .8 * power) * (source === self ? 1 : .5), { type: 'magic', tag: 'tea-wave' })
        }
      }
      wave(self, direction)
      for (const clone of c.world.units) {
        if (clone.kind === 'clone' && clone.owner === self.id && clone.hp > 0 && clone.expires > c.now) {
          wave(clone, dir(clone, aim))
        }
      }
    } else {
      const doubles = [0, 1, 2].map(i => c.clone(add(aim, rotate(direction, i * 2 * Math.PI / 3), 1.8), 1.3))
      c.fx('tea-mirage', aim, radius)
      c.after(1.2, () => {
        const hit = new Set<number>()
        for (const clone of doubles) {
          if (clone.hp <= 0 || clone.expires <= c.now) continue
          c.fx('tea-burst', clone, radius)
          for (const t of c.enemies(clone, radius)) {
            c.damage(t, (160 + 12 * self.level + .82 * power) * (hit.has(t.id) ? .35 : 1), { type: 'magic', tag: 'tea-burst' })
            hit.add(t.id)
          }
          clone.expires = c.now
        }
      })
    }
  },
}

const little: Kit = {
  hero: {
    id: 'little', name: ['小奶蛙', 'Little Milky Frog', '小奶蛙'], title: ['山谷小學徒', 'Valley Apprentice', '山谷小学徒'],
    lanes: ['mid'], role: 'mage', color: '#79e4b6', magic: true,
    hp: 1090, ad: 76, armor: 28, mr: 30, range: 6.6, speed: 5.25, interval: 1.06,
    passive: {
      name: ['升級先長腳', 'Level Up, Shoe Up', '升级先长脚'],
      desc: ['每升一級，腳印半徑增加 0.1 米。10 級起，踩擊額外造成 30% 傷害。', 'Each level adds 0.1m to your footprint. From level 10, stomps deal 30% more damage.', '每升一级，脚印半径增加 0.1 米。10 级起，踩击额外造成 30% 伤害。'],
    },
    skills: [
      {
        name: ['大腳蓋章', 'Sole Stamp', '大脚盖章'],
        desc: ['0.55 秒後巨腳踩落，造成魔法傷害並擊飛敵人 0.65 秒。', 'After 0.55s, stomp the area for magic damage and knock enemies up for 0.65s.', '0.55 秒后巨脚踩落，造成魔法伤害并击飞敌人 0.65 秒。'],
        aim: 'area', range: 8.5, radius: 2.1, cd: 5.5, cost: 35,
      },
      {
        name: ['借我抄一下', 'Copy That Homework', '借我抄一下'],
        desc: ['模仿其他英雄在 8 秒內最近施放的技能，敵我皆可。無招可學時改用「大腳蓋章」。', 'Copy the latest ally or enemy skill from the last 8s. If none is available, use Sole Stamp.', '模仿其他英雄在 8 秒内最近施放的技能，敌我皆可。无招可学时改用「大脚盖章」。'],
        aim: 'area', range: 10, radius: 2, cd: 10, cost: 55,
      },
      {
        name: ['戲弄壁諾機兩次', 'Encore Machine', '戏弄壁诺机两次'],
        desc: ['立即刷新前兩招。4 秒內施放的技能在 0.45 秒後免費重複一次。', 'Ready both other skills. For 4s, each spell echoes once after 0.45s at no extra cost.', '立即刷新前两招。4 秒内施放的技能在 0.45 秒后免费重复一次。'],
        aim: 'self', range: 0, radius: 1.5, cd: 36, cost: 80,
      },
    ],
  },
  cast(c) {
    const { self, slot, target } = c
    if (slot === 2) {
      if (c.echo) return
      c.fx('little-valley', self, 1.5)
      self.cd[0] = self.cd[1] = 0
      self.state.littleEcho = c.now + 4
      return
    }
    const at = pos(c.aim)
    // Memorize the same cast for both repetitions, even if another hero casts in between.
    const learned = slot === 1 && !c.echo ? c.recent() : undefined
    const perform = () => {
      if (learned && learned.hero !== 'little') {
        c.fx('little-copy', self, 1, at)
        c.repeat(learned.hero, learned.slot, at, target)
      } else {
        const radius = little.hero.skills[0].radius + .1 * (self.level - 1)
        c.zone('little-footprint', at, radius, .55, 1, () => {})
        c.after(.55, () => {
          c.fx('little-stomp', at, radius)
          const damage = (100 + self.level * 8 + .8 * self.stats.ap) * (self.level >= 10 ? 1.3 : 1)
          for (const t of c.enemies(at, radius)) {
            c.buff(t, 'airborne', .65)
            c.damage(t, damage, { type: 'magic', tag: 'little-stomp' })
          }
        })
      }
    }
    perform()
    if (!c.echo && self.state.littleEcho > c.now) c.after(.45, perform)
  },
}

export const shooters: KitGroup = { mouse, fish, rabbit, rooster, soy, tea, little }
