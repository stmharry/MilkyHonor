import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { items } from '../sim/items/catalog.ts'
import { dir, dist, dot } from '../sim/math.ts'
import type { Frame, GameEvent, HeroId, Lane, Lang, Side, Unit, Words } from '../sim/types.ts'
import { heroNames, waveUnit } from '../sim/units.ts'
import { lanes } from '../ui/words.ts'
import {
  camps,
  campSteals,
  chases,
  duels,
  earnings,
  epics,
  escapes,
  fights,
  jungle,
  pressure,
  purchases,
  rallies,
  scoreboard,
  sieges,
  ultimates,
  waves,
} from './banter.ts'
import { shrineContest, shrineName } from './aram.ts'
import * as aram from './copy/aram.ts'
import * as lines from './field-lines.ts'
import { castName } from './names.ts'
import { perfect, photoFinish, tight } from './drama.ts'
import { stink } from './copy/mai.ts'
import { Delivery, scriptSalt, signatures } from './variety.ts'
import { approximateGold, readOpening } from './desk-lines.ts'
import { RosterTalk } from './roster-talk.ts'
import { Rotation } from './rotation.ts'
import type { Callout, Mood } from './types.ts'

export function side(l: Lang, team: Side) {
  return team === 0
    ? tx(l, '藍方', 'Blue', '蓝方')
    : team === 1
      ? tx(l, '紅方', 'Red', '红方')
      : tx(l, '野區', 'Jungle', '野区')
}

export function laneName(l: Lang, lane?: Lane) {
  return lane && Object.hasOwn(lanes, lane) ? tr(l, lanes[lane]) : ''
}

type Copy = () => [title: string, body: string, mood: Mood, spoken: string]
type Aside = Required<Pick<Callout, 'team' | 'title' | 'body' | 'mood' | 'spoken'>> & Pick<Callout, 'topic'>
type Offer = (key: string, weight: number, team: Side, copy: Copy, event?: GameEvent) => void

const health = (u: Unit) => u.hp / u.stats.hp
const percent = (u: Unit) => Math.ceil(health(u) * 100)
const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
const topics = ['push', 'gold', 'kda', 'family', 'tempo', 'lane'] as const
const deskMoods = ['analytic', 'dry', 'calm', 'analytic', 'calm'] as const
const laneMoods = ['analytic', 'calm', 'dry'] as const
const categoryDelay = 12
const pickupVariants = [0, 1, 2] as const
const join = (l: Lang, ...parts: string[]) => parts.join(l === 'en' ? ' ' : '')

// Keep mirror picks and matching display names distinct even without the ticker's team label.
export function player(l: Lang, f: Frame, id: number, withHero = false) {
  const u = f.roster.find((v) => v.id === id)
  if (!u) return
  const name = castName(l, u, withHero)
  if (!name) return
  const mirror = f.roster.some(
    (v) =>
      v.team !== u.team &&
      (v.hero === u.hero || castName(l, v, withHero)?.toLowerCase() === name.toLowerCase()),
  )
  return mirror ? join(l, side(l, u.team), name) : name
}

export class LiveCommentary {
  private delivery: Delivery
  private rotation: Rotation
  private cooldown = new Map<string, number>()
  private towerHealth = new Map<number, number>()
  // Simulator events count up from 1, lead changes count down from -1.
  private synthetic = Number.MIN_SAFE_INTEGER
  private joined?: number
  private previous = -Infinity
  private lastEvent = 0
  private lastStats = ''
  private lastGold = 0
  private readonly order: (typeof topics)[number][]
  private nextTopic = 0
  private goldAt?: number
  private meeting = 0
  private pitIndex = 0
  private lastTowers = ''
  private lastFormation = ''
  private rosterTalk: RosterTalk

  constructor(
    private lang: Lang,
    seed = 0,
  ) {
    this.rotation = new Rotation(seed)
    this.order = topics.map(() => this.rotation.pick(topics, 919))
    this.rosterTalk = new RosterTalk(seed)
    this.delivery = new Delivery(lang, seed)
  }

  next(lines: Words[], seed = 0): string {
    return tr(this.lang, this.rotation.pick(lines, seed ^ scriptSalt(lines)))
  }

  pickup(who: string) {
    return aram.pickup(this.lang, who, this.rotation.pick(pickupVariants))
  }

  get aside() { return this.delivery.aside }

  update(
    f: Frame,
    last: number,
    quiet: boolean,
    seen: ReadonlySet<number>,
    afterAmbience = false,
  ): Callout | undefined {
    this.delivery.aside = undefined
    const l = this.lang
    this.joined ??= f.time
    const gap = f.time - last
    const previous = this.previous
    this.previous = f.time
    const cursor = this.lastEvent
    this.lastEvent = f.events.at(-1)?.id ?? cursor
    const open = quiet && f.time > previous && (last === 0 || gap >= 2)
    // Weights 1–2 wait for the ambient slot. Live action (3+) can cut in
    // after two seconds. Only render the winner so other pools stay fresh.
    let best: { key: string; weight: number; team: Side; copy: Copy; event?: GameEvent } | undefined
    const offer: Offer = (key, weight, team, copy, event) => {
      if (weight <= (best?.weight ?? 0) || f.time < (this.cooldown.get(key) ?? 0)) return
      if (weight < 3 && last !== 0 && gap < 4.5) return
      best = { key, weight, team, copy, event }
    }

    // Sample even on busy frames so an already damaged tower never becomes
    // a fresh siege on a mid-match join or after an unrelated headline.
    let tyrant: Unit | undefined
    let overlord: Unit | undefined
    for (const u of f.units) {
      if (u.kind === 'tyrant') tyrant = u
      if (u.kind === 'overlord') overlord = u
      if (u.kind !== 'tower' || u.hp <= 0) continue
      const hp = health(u)
      const old = this.towerHealth.get(u.id) ?? hp
      this.towerHealth.set(u.id, hp)
      if (!open) continue
      const limit = old > 0.2 && hp <= 0.2 ? 20 : old > 0.45 && hp <= 0.45 ? 45 : 0
      if (limit)
        offer('tower' + limit, limit === 20 ? 7 : 4, u.team, () => {
          const road = laneName(l, u.lane)
          const left = percent(u)
          const tower = join(l, side(l, u.team), join(l, road, tx(l, '塔', 'tower')).trim())
          return [
            tx(l, road + '守塔', road + ' siege', road + '守塔'),
            limit === 20
              ? tx(
                  l,
                  `塔剩 ${left}%，快來救火！`,
                  `Tower at ${left}%. Send help!`,
                  `塔剩 ${left}%，快来救火！`,
                )
              : tx(
                  l,
                  `塔剩 ${left}%，地基在發抖。`,
                  `Tower at ${left}%. Foundations shaking.`,
                  `塔剩 ${left}%，地基在发抖。`,
                ),
            'tense',
            this.delivery.say(
              readOpening(this.rotation, l, 'siege', { tower, hp: left }),
              this.next(f.mode === 'aram' ? aram.sieges : sieges),
            ),
          ]
        })
    }
    // Keep player highlights audible even when a wave or desk line began
    // just before the cast. The speech queue can preempt ambience; it must
    // never replace a kill or a simultaneous objective with this aside.
    if (!open && !(afterAmbience && quiet && f.time > previous)) return

    if (open && f.mode === 'aram' && f.time >= (this.cooldown.get('contest') ?? 0) && shrineContest(f, f.roster)) {
      offer('contest', 5, 2, () => {
        const line = this.next(aram.contests)
        return [tx(l, '神壇爭奪', 'Shrine contest', '神坛争夺'), line, 'tense', line]
      })
    }

    let trade: GameEvent | undefined
    for (let i = f.events.length - 1; i >= 0; i--) {
      const e = f.events[i]
      // A player input can arrive just after the last frame and still carry
      // its timestamp. The simulator's monotonic ID distinguishes that case.
      if (e.id <= cursor || e.time < previous || f.time - e.time >= 1) break
      if (e.time > f.time || e.time < last || seen.has(e.id)) continue
      if (!open && (e.type !== 'cast' || e.slot !== 2 || !f.roster.some((u) => u.id === e.source && !u.bot)))
        continue
      if (e.type === 'hit') {
        const target = f.roster.find((u) => u.id === e.target)
        if (!target) {
          const boss = e.target === tyrant?.id ? tyrant : e.target === overlord?.id ? overlord : undefined
          if (boss && boss.hp > 0 && e.team !== 2) this.epic(f, boss, e, offer)
          continue
        }
        const source = f.roster.find((u) => u.id === e.source)
        if (!source || source.team === target.team || source.hp <= 0 || target.hp <= 0) continue
        trade ??= e
        if (!target.moving || !source.moving || health(target) >= 0.3 || dist(source, target) > 9) continue
        const away = dir(source, target)
        if (dot(away, target.dir) <= 0 || dot(away, source.dir) <= 0) continue
        offer(
          'chase',
          5,
          source.team,
          () => {
            const hp = percent(target)
            const tail = this.next(chases)
            const hunter = player(l, f, source.id) ?? side(l, source.team)
            const runner = player(l, f, target.id) ?? side(l, target.team)
            return [
              tx(l, '追擊', 'Chase', '追击'),
              join(
                l,
                tx(
                  l,
                  `${hunter}追擊，${runner}剩 ${hp}%。`,
                  `${hunter} in pursuit. ${runner} at ${hp}%.`,
                  `${hunter}追击，${runner}剩 ${hp}%。`,
                ),
                tail,
              ),
              'tense',
              this.delivery.say(this.rotation.pick(lines.chase)(l, hunter, runner, hp), tail),
            ]
          },
          e,
        )
      } else this.event(f, e, offer)
    }
    if (trade && f.time >= (this.cooldown.get('fight') ?? 0)) this.fight(f, trade, offer)
    if (best) {
      const { key, weight, team, copy, event } = best
      this.cooldown.set(key, f.time + (key === 'wave' ? 55 : key === 'contest' ? 30 : categoryDelay))
      const [title, body, mood, spoken] = copy()
      return {
        topic: key,
        id: event?.id ?? this.synthetic++,
        time: event?.time ?? f.time,
        team,
        priority: weight >= 3 ? 1 : 0,
        title: team === 2 ? title : side(l, team) + ' · ' + title,
        body,
        mood,
        spoken,
      }
    }
    if (gap < 5 || f.time - this.joined < 5) return
    const aside = this.lull(f)
    if (aside) return { id: this.synthetic++, time: f.time, priority: 0, ...aside }
  }

  private event(f: Frame, e: GameEvent, offer: Offer) {
    const l = this.lang
    const actor = (withHero = false) => player(l, f, e.source, withHero) ?? side(l, e.team)
    if (f.mode === 'aram') {
      if (e.type === 'objective' || e.type === 'recall') return
      if (e.type === 'rune') {
        // Normal tape pickups are already in seen. Also support a raw frame.
        if (e.tag === 'shrine') offer('shrine', 6, e.team, () => {
          const line = this.pickup(actor())
          return [shrineName(l), line, 'calm', line]
        }, e)
        return
      }
    }
    if (e.type === 'cast' && e.slot === 2) {
      const key = e.tag ?? f.roster.find((u) => u.id === e.source)?.hero
      if (!key || !Object.hasOwn(heroes, key)) return
      offer(
        'ultimate',
        8,
        e.team,
        () => {
          // Echo casts can have a different skill owner from their caster.
          const skill = tr(l, heroes[key as HeroId].skills[2].name)
          const cue = this.delivery.signature(key as HeroId, 'ultimate')
          const tail = cue ?? this.next(ultimates)
          const who = actor(true)
          return [
            tx(l, '大招出手', 'Ultimate', '大招出手'),
            join(
              l,
              tx(l, `${who}使出${skill}！`, `${who} unleashes ${skill}!`, `${who}使出${skill}！`),
              tail,
            ),
            'tense',
            this.delivery.say(this.rotation.pick(lines.cast)(l, who, skill), tail, !!cue),
          ]
        },
        e,
      )
    } else if (e.type === 'cast' && e.slot !== undefined) {
      const key = e.tag ?? f.roster.find((u) => u.id === e.source)?.hero
      if (!key || !Object.hasOwn(signatures, key)) return
      const id = key as HeroId
      const slot = e.slot
      const ambush = id === 'mai' && slot === 1
      if (!ambush && slot !== signatures[id].slot) return
      // Reserve this channel for quieter moments. A basic cast cannot crowd
      // a chase, an ultimate or a teamfight out of the broadcast.
      offer(
        'signature',
        2,
        e.team,
        () => {
          const skill = tr(l, heroes[id].skills[slot].name)
          const line = tx(
            l,
            actor(true) + '使出' + skill + '！',
            actor(true) + ' casts ' + skill + '!',
            actor(true) + '使出' + skill + '！',
          )
          const tail = ambush ? this.next(stink) : this.delivery.signature(id, 'skill')!
          return [
            tx(l, '招牌動作', 'Signature play', '招牌动作'),
            join(l, line, tail),
            'playful',
            this.delivery.say(line, tail, true),
          ]
        },
        e,
      )
    } else if (e.type === 'buy' && e.tag && e.amount === 1) {
      if (!Object.hasOwn(items, e.tag)) return
      const item = items[e.tag]
      // A tier-three recipe contains at least one combined component.
      if (!item?.parts.some((id) => items[id].parts.length > 0)) return
      offer(
        'buy',
        3,
        e.team,
        () => {
          const gear = tr(l, item.name)
          const tail = this.next(purchases)
          const who = actor()
          return [
            tx(l, '大裝成形', 'Item complete', '大装成形'),
            join(l, tx(l, `${who}合出${gear}。`, `${who} finishes ${gear}.`, `${who}合出${gear}。`), tail),
            'playful',
            this.delivery.say(this.rotation.pick(lines.buy)(l, who, gear), tail),
          ]
        },
        e,
      )
    } else if (
      e.type === 'recall' ||
      (e.type === 'spell' && (e.tag === 'flash' || e.tag === 'heal' || e.tag === 'restore'))
    ) {
      const caster = f.roster.find((u) => u.id === e.source)
      if (!caster || caster.hp <= 0) return
      const heal = e.tag === 'heal' || e.tag === 'restore'
      // Both heal spells apply 22% before emitting the spell event.
      const low = heal
        ? f.roster.some(
            (u) =>
              u.team === caster.team &&
              u.hp > 0 &&
              health(u) < 0.52 &&
              (u === caster || (e.tag === 'heal' && dist(caster, u) <= 6)),
          )
        : health(caster) < 0.3
      if (!low) return
      const recall = e.type === 'recall'
      offer(
        recall ? 'recall' : heal ? 'heal' : 'flash',
        6,
        e.team,
        () => {
          const tail = this.next(escapes)
          const action = recall ? lines.recall : heal ? lines.heal : lines.flash
          const who = actor()
          return [
            recall
              ? tx(l, '殘血回城', 'Risky recall', '残血回城')
              : heal
                ? tx(l, '極限治療', 'Clutch heal', '极限治疗')
                : tx(l, '極限閃現', 'Clutch flash', '极限闪现'),
            join(
              l,
              recall
                ? tx(
                    l,
                    who + '開始讀條，別被打斷！',
                    who + ' starts recall. Don’t get clipped!',
                    who + '开始读条，别被打断！',
                  )
                : heal
                  ? tx(l, who + '緊急補血。', who + ' pops a heal.', who + '紧急补血。')
                  : tx(l, who + '閃了！', who + ' blinks!', who + '闪了！'),
              tail,
            ),
            'tense',
            this.delivery.say(this.rotation.pick(action)(l, who), tail),
          ]
        },
        e,
      )
    } else if (e.type === 'wave' && Number.isInteger(e.amount)) {
      offer(
        'wave',
        1,
        2,
        () => {
          const body = this.next(f.mode === 'aram' ? aram.waves : waves)
          return [
            tx(l, `第 ${e.amount} 波`, `Wave ${e.amount}`, `第 ${e.amount} 波`),
            body,
            'calm',
            this.delivery.say(readOpening(this.rotation, l, 'wave', { n: e.amount! }), body),
          ]
        },
        e,
      )
    } else if (e.type === 'objective' && e.tag && Object.hasOwn(camps, e.tag)) {
      const tag = e.tag
      const camp = camps[tag]
      offer(
        'camp',
        2,
        e.team,
        () => {
          const what =
            tag === 'red'
              ? tx(l, '紅增益', 'red buff', '红增益')
              : tag === 'blue'
                ? tx(l, '藍增益', 'blue buff', '蓝增益')
                : tr(l, heroNames[tag as keyof typeof heroNames])
          const tail = this.next(e.steal ? campSteals : jungle)
          const action = e.steal ? lines.steal : lines.clear
          const spoken = this.delivery.say(this.rotation.pick(action)(l, actor(), what), tail)
          if (e.steal) return [tx(l, '搶野', 'Camp steal', '抢野'), spoken, 'playful', spoken]
          const source = f.roster.find((u) => u.id === e.source)
          return [
            (source && castName(l, source)) ?? tx(l, '野區', 'Jungle', '野区'),
            join(l, tr(l, camp), tail),
            'playful',
            spoken,
          ]
        },
        e,
      )
    } else if (e.type === 'rune' && e.tag === 'rally') {
      offer(
        'rune',
        2,
        e.team,
        () => {
          const who = actor()
          return [
            tx(l, '先鋒符文', 'Rally rune', '先锋符文'),
            tx(
              l,
              `${who}拿到符文，下一波加派先鋒。`,
              `${who} takes the rune. Vanguard next wave.`,
              `${who}拿到符文，下一波加派先锋。`,
            ),
            'tense',
            join(
              l,
              tx(
                l,
                `${who}拿到先鋒符文，下波有先鋒！`,
                `${who} takes the rally rune! Vanguard next wave!`,
                `${who}拿到先锋符文，下波有先锋！`,
              ),
              this.next(rallies),
            ),
          ]
        },
        e,
      )
    }
  }

  private epic(f: Frame, u: Unit, e: GameEvent, offer: Offer) {
    const l = this.lang
    offer(
      'epic',
      4,
      e.team,
      () => {
        const boss = u.kind === 'tyrant' ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord')
        const hp = percent(u)
        const who = player(l, f, e.source) ?? side(l, e.team)
        return [
          tx(l, '進攻' + boss, boss + ' under attack', '进攻' + boss),
          hp <= 30
            ? tx(
                l,
                `${who}出手，剩 ${hp}%，誰能搶到最後一下？`,
                `${who} hits! ${hp}% left. Who gets the last hit?`,
                `${who}出手，剩 ${hp}%，谁能抢到最后一下？`,
              )
            : tx(
                l,
                `${who}出手，還有 ${hp}%，河道要熱鬧了。`,
                `${who} hits! ${hp}% left. Keep an eye on the river.`,
                `${who}出手，还有 ${hp}%，河道要热闹了。`,
              ),
          'tense',
          this.delivery.say(readOpening(this.rotation, l, 'epic', { a: who, boss, hp }), this.next(epics)),
        ]
      },
      e,
    )
  }

  // The frame already carries 2.4 seconds of hits. Check one local exchange
  // per update and count only actual participants, never nearby spectators.
  private fight(f: Frame, e: GameEvent, offer: Offer) {
    const anchor = f.roster.find((u) => u.id === e.target)!
    const nearby = new Map(f.roster.filter((u) => u.hp > 0 && dist(u, anchor) <= 12).map((u) => [u.id, u]))
    const trading = new Set<number>()
    let hits = 0
    let returned = false
    for (let i = f.events.length - 1; i >= 0; i--) {
      const hit = f.events[i]
      if (f.time - hit.time > 1.8) break
      if (hit.time > f.time || hit.type !== 'hit') continue
      const a = nearby.get(hit.source)
      const b = nearby.get(hit.target)
      if (!a || !b || a.team === b.team) continue
      trading.add(a.id)
      trading.add(b.id)
      returned ||= a.team === anchor.team
      hits++
    }
    if (!returned || !trading.has(e.source)) return
    const l = this.lang
    const n = trading.size
    const attacker = () => player(l, f, e.source) ?? side(l, e.team)
    const victim = () => player(l, f, anchor.id) ?? side(l, anchor.team)
    if (n >= 3)
      offer(
        'fight',
        6,
        2,
        () => {
          const bridge = f.mode === 'aram'
          const tail = this.next(bridge ? aram.brawls : fights)
          const line = this.delivery.say(this.rotation.pick(lines.fight)(l, attacker(), victim(), n), tail, bridge)
          if (bridge && n >= 4) return [tx(l, '橋上團戰', 'Bridge brawl', '桥上团战'), line, 'tense', line]
          return [
            n >= 4
              ? tx(l, '團戰爆發', 'Teamfight', '团战爆发')
              : tx(l, '小規模團戰', 'Skirmish', '小规模团战'),
            line,
            'tense',
            line,
          ]
        },
        e,
      )
    else if (n === 2 && hits >= 4)
      offer(
        'fight',
        4,
        2,
        () => {
          const tail = this.next(duels)
          const line = this.delivery.say(this.rotation.pick(lines.duel)(l, attacker(), victim()), tail)
          return [tx(l, '激烈單挑', 'Duel heating up', '激烈单挑'), line, 'tense', line]
        },
        e,
      )
  }

  private lull(f: Frame): Aside | undefined {
    const l = this.lang
    const totals = [0, 0]
    let rich: Unit | undefined
    let star: Unit | undefined
    for (const u of f.roster) {
      if (u.team === 2) continue
      totals[u.team] += u.score.earned
      if (!rich || u.score.earned > rich.score.earned) rich = u
      if (!star || u.score.kills + u.score.assists > star.score.kills + star.score.assists) star = u
    }
    const delta = Math.round(totals[0]) - Math.round(totals[1])
    const gap = Math.abs(delta)
    const leader = delta > 0 ? 0 : 1
    if (f.mode === 'aram' && f.time >= (this.cooldown.get('formation') ?? 0)) {
      const formation = this.formation(f)
      if (formation) {
        this.cooldown.set('formation', f.time + 28)
        return formation
      }
    }
    const close = photoFinish(l, f, gap)
    if (close && f.time >= (this.cooldown.get('close') ?? 0)) {
      this.cooldown.set('close', f.time + 42)
      // The ticker retains exact gold. The booth calls the close score or the
      // small margin, without reciting another handful of individual coins.
      const margin =
        Math.abs(f.kills[0] - f.kills[1]) <= 1 && f.kills[0] + f.kills[1] > 0
          ? tx(
              l,
              `人頭比 ${f.kills[0]} 比 ${f.kills[1]}！`,
              `Kills are ${f.kills[0]} to ${f.kills[1]}!`,
              `人头比 ${f.kills[0]} 比 ${f.kills[1]}！`,
            )
          : tx(l, '兩邊經濟咬得好緊！', 'Almost nothing between them on gold!', '两边经济咬得好紧！')
      return {
        ...close,
        topic: 'close',
        team: 2,
        mood: 'tense',
        spoken: this.delivery.say(margin, this.next(tight), true),
      }
    }
    // Walk the shuffled topics once. An unavailable play does not reserve
    // the mic, and we consume copy only for the topic that actually airs.
    for (let i = 0; i < topics.length; i++) {
      const topic = this.order[this.nextTopic++ % this.order.length]
      if (f.time < (this.cooldown.get(topic) ?? 0)) continue
      switch (topic) {
        case 'push': {
          const push = this.push(f)
          if (!push) continue
          this.cooldown.set(topic, f.time + 15)
          return { ...push, topic }
        }
        case 'gold': {
          if (!rich || !gap || delta === this.lastGold) continue
          const elapsed = f.time - (this.goldAt ?? this.joined ?? 0)
          if (Math.abs(delta - this.lastGold) < 250 && elapsed < 40) continue
          this.goldAt = f.time
          this.lastGold = delta
          this.cooldown.set(topic, f.time + 38)
          const amount = Math.round(rich.score.earned)
          const who = join(l, side(l, rich.team), castName(l, rich) ?? '').trim()
          const team = side(l, leader)
          const tail = this.next(earnings)
          const fact = readOpening(this.rotation, l, 'gold', {
            team,
            a: player(l, f, rich.id) ?? side(l, rich.team),
            gap: approximateGold(l, gap),
            sum: approximateGold(l, amount),
          })
          return {
            team: leader,
            topic,
            title: join(l, team, tx(l, `領先 ${gap} 金`, `leads by ${gap} gold`, `领先 ${gap} 金`)),
            body: join(
              l,
              tx(
                l,
                `${who}賺了 ${amount} 金。`,
                `${who} has earned ${amount} gold.`,
                `${who}赚了 ${amount} 金。`,
              ),
              tail,
            ),
            mood: this.rotation.pick(deskMoods, 47),
            spoken: this.delivery.say(fact, tail),
          }
        }
        case 'kda': {
          if (!star) continue
          const { kills: k, deaths: d, assists: s } = star.score
          const stats = [star.id, k, d, s].join('/')
          if (k + s === 0 || this.lastStats === stats) continue
          this.lastStats = stats
          this.cooldown.set(topic, f.time + 43)
          const clean = k >= 4 && d === 0
          const tail = this.next(clean ? perfect : scoreboard)
          const kills = count(k, 'kill'),
            assists = count(s, 'assist'),
            deaths = count(d, 'death')
          const fact = readOpening(this.rotation, l, 'kda', {
            a: player(l, f, star.id) ?? side(l, star.team),
            k,
            s,
            d,
            n: k + s,
            kills,
            assists,
            deaths,
            plays: count(k + s, 'takedown'),
          })
          return {
            topic,
            team: star.team,
            title: join(l, side(l, star.team), castName(l, star) ?? '', tx(l, '戰績', 'KDA', '战绩')),
            body: join(
              l,
              tx(
                l,
                `${k} 殺 ${d} 死 ${s} 助攻。`,
                `${kills}, ${deaths}, ${assists}.`,
                `${k} 杀 ${d} 死 ${s} 助攻。`,
              ),
              tail,
            ),
            mood: clean ? 'calm' : this.rotation.pick(deskMoods, 47),
            spoken: this.delivery.say(fact, tail),
          }
        }
        case 'lane': {
          if (f.mode === 'aram') continue
          const minions = f.units.filter((u) => u.hp > 0 && waveUnit(u))
          const meetings = minions.filter(
            (a) => a.lane && minions.some((b) => b.team !== a.team && b.lane === a.lane && dist(a, b) <= 6),
          )
          if (!meetings.length) continue
          const lane = laneName(l, meetings[this.meeting++ % meetings.length].lane)
          if (!lane) continue
          this.cooldown.set(topic, f.time + 16)
          const body = this.rotation.pick(lines.meeting)(l, lane)
          return {
            topic,
            team: 2,
            title: tx(l, '兵線觀察', 'Lane check', '兵线观察'),
            body,
            mood: this.rotation.pick(laneMoods, 69),
            spoken: body,
          }
        }
        case 'tempo': {
          const towers = [0, 0]
          const pits: Unit[] = []
          for (const u of f.units) {
            if (u.hp <= 0) continue
            if (u.kind === 'tower' && u.team !== 2) towers[u.team]++
            if ((u.kind === 'tyrant' || u.kind === 'overlord') && u.deadUntil <= f.time) pits.push(u)
          }
          const changed = this.lastTowers !== towers.join('/')
          const pit = pits.length ? pits[this.pitIndex % pits.length] : undefined
          const countTowers = changed
          if (!countTowers && !pit) continue
          if (countTowers) this.lastTowers = towers.join('/')
          else this.pitIndex++
          this.cooldown.set(topic, f.time + 24)
          const body = f.mode === 'aram'
            ? tx(
                l,
                `橋上還有幾座塔？藍方 ${towers[0]} 座，紅方 ${towers[1]} 座。`,
                `Towers left on the bridge. Blue ${towers[0]}, Red ${towers[1]}.`,
                `桥上还有几座塔？蓝方 ${towers[0]} 座，红方 ${towers[1]} 座。`,
              )
            : countTowers
              ? readOpening(this.rotation, l, 'towers', { b: towers[0], r: towers[1] })
              : readOpening(this.rotation, l, 'pit', {
                  boss: pit!.kind === 'tyrant' ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord'),
                })
          return {
            topic,
            team: 2,
            title: countTowers
              ? tx(l, '防線盤點', 'Towers standing', '防线盘点')
              : tx(l, '河道觀察', 'River watch', '河道观察'),
            body,
            spoken: body,
            mood: countTowers ? 'calm' : 'analytic',
          }
        }
        case 'family':
          if (f.time - (this.joined ?? 0) >= 10) return this.tableTalk(f)
      }
    }
    if (f.mode === 'aram' && f.time < (this.cooldown.get('family') ?? 0)) return
    return this.tableTalk(f)
  }

  private formation(f: Frame): Aside | undefined {
    const l = this.lang
    for (const team of [0, 1] as const) {
      const group = f.roster.filter((u) => u.team === team && u.hp > 0)
      if (group.length < 3) continue
      // The bridge runs west to east. Seat lane IDs do not indicate roles.
      group.sort((a, b) => team === 0 ? b.x - a.x : a.x - b.x)
      const [front, second] = group
      const isolated = Math.abs(front.x - second.x) >= 8
      const compact = group.every((u) => dist(u, front) <= 5)
      const state = isolated ? 'isolated' : 'compact'
      if ((!isolated && !compact) || state === this.lastFormation) continue
      this.lastFormation = state
      const who = player(l, f, front.id) ?? side(l, team)
      const color = side(l, team)
      const n = group.length
      const body = isolated
        ? tx(
            l,
            `${who}衝在最前面，隊友還差一段，能接上嗎？`,
            `${who} is well ahead of the pack. Can the others get in range?`,
            `${who}冲在最前面，队友还差一段，能跟上吗？`,
          )
        : tx(
            l,
            `${color}${n} 人站得很密，小心一起吃到控場。`,
            `${color} has ${n} grouped tightly. One stun could catch the whole formation.`,
            `${color}${n} 人站得很密，小心一起吃到控制。`,
          )
      const title = tx(l, '橋上陣形', 'Bridge formation', '桥上阵型')
      return { team, topic: 'formation', title, body, mood: 'tense', spoken: body }
    }
  }

  private tableTalk(f: Frame): Aside {
    if (f.mode === 'aram') {
      const body = this.next(aram.tactics)
      this.cooldown.set('family', f.time + 15)
      const title = tx(this.lang, '橋上戰術', 'Bridge tactics', '桥上战术')
      return { topic: 'bridge', team: 2, title, body, mood: 'calm', spoken: body }
    }
    const body = tr(this.lang, this.rosterTalk.line(f))
    this.cooldown.set('family', f.time + 10)
    return {
      topic: 'family',
      team: 2,
      title: tx(this.lang, '奶氏家族', 'Family spotlight', '奶氏家族'),
      body,
      mood: 'playful',
      spoken: body,
    }
  }

  private push(f: Frame): Aside | undefined {
    const l = this.lang
    for (const u of f.units) {
      if (u.hp <= 0 || (u.kind !== 'tower' && u.kind !== 'crystal')) continue
      let count = 0
      for (const v of f.units) {
        if (v.hp > 0 && v.team !== u.team && waveUnit(v) && dist(u, v) <= 9) count++
      }
      if (count < 2) continue
      const team: Side = u.team === 0 ? 1 : 0
      const lane = laneName(l, u.lane)
      const target = u.kind === 'tower' ? tx(l, '防禦塔', 'tower', '防御塔') : tx(l, '水晶', 'crystal')
      const goal = u.kind === 'tower' && lane ? join(l, lane, target) : target
      const who = side(l, team)
      const tail = this.next(pressure)
      return {
        team,
        title: join(l, side(l, team), lane, tx(l, '推進', 'push', '推进')),
        body: join(
          l,
          tx(
            l,
            `${count} 隻小兵壓到${target}前。`,
            `${count} minions at the ${target}.`,
            `${count} 个小兵压到${target}前。`,
          ),
          tail,
        ),
        mood: 'tense',
        spoken: this.delivery.say(
          readOpening(this.rotation, l, 'pressure', { team: who, n: count, goal }),
          tail,
        ),
      }
    }
  }
}
