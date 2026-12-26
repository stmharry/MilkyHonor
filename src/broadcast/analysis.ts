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
  family,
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
import * as lines from './field-lines.ts'
import { Rotation } from './rotation.ts'
import type { Callout, Mood } from './types.ts'

export function side(l: Lang, team: Side) {
  return team === 0
    ? tx(l, '藍方', 'Blue', '蓝方')
    : team === 1
      ? tx(l, '紅方', 'Red', '红方')
      : tx(l, '野區', 'Jungle', '野区')
}

// Both the ticker and speech use only catalogue names, never player input.
export function hero(l: Lang, f: Frame, id: number) {
  const key = f.roster.find((u) => u.id === id)?.hero
  return key && Object.hasOwn(heroes, key) ? tr(l, heroes[key].name) : undefined
}

export function laneName(l: Lang, lane?: Lane) {
  return lane && Object.hasOwn(lanes, lane) ? tr(l, lanes[lane]) : ''
}

type Copy = () => [title: string, body: string, mood: Mood, spoken: string]
type Aside = Required<Pick<Callout, 'team' | 'title' | 'body' | 'mood' | 'spoken'>>
type Offer = (key: string, weight: number, team: Side, copy: Copy, event?: GameEvent) => void

const health = (u: Unit) => u.hp / u.stats.hp
const percent = (u: Unit) => Math.ceil(health(u) * 100)
const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
const categoryDelay = 12
const join = (l: Lang, ...parts: string[]) => parts.join(l === 'en' ? ' ' : '')

function player(l: Lang, f: Frame, id: number, fallback: Side) {
  const u = f.roster.find((v) => v.id === id)
  const name = hero(l, f, id)
  if (!u || !name) return side(l, fallback)
  return f.roster.some((v) => v.team !== u.team && v.hero === u.hero) ? join(l, side(l, u.team), name) : name
}

export class LiveCommentary {
  private rotation: Rotation
  private cooldown = new Map<string, number>()
  private towerHealth = new Map<number, number>()
  // Simulator events count up from 1, lead changes count down from -1.
  private synthetic = Number.MIN_SAFE_INTEGER
  private joined?: number
  private previous = -Infinity
  private lastStats = ''
  private lastGold = ''

  constructor(
    private lang: Lang,
    seed = 0,
  ) {
    this.rotation = new Rotation(seed)
  }

  next(lines: Words[], seed = 0): string {
    return tr(this.lang, this.rotation.pick(lines, seed))
  }

  update(f: Frame, last: number, quiet: boolean, seen: ReadonlySet<number>): Callout | undefined {
    const l = this.lang
    this.joined ??= f.time
    const gap = f.time - last
    const previous = this.previous
    this.previous = f.time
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
            join(
              l,
              tx(l, `${tower}只剩 ${left}%！`, `${tower} down to ${left}%!`, `${tower}只剩 ${left}%！`),
              this.next(sieges),
            ),
          ]
        })
    }
    if (!open) return

    let trade: GameEvent | undefined
    for (let i = f.events.length - 1; i >= 0; i--) {
      const e = f.events[i]
      if (e.time <= previous || f.time - e.time >= 1) break
      if (e.time > f.time || e.time < last || seen.has(e.id)) continue
      if (e.type === 'hit') {
        const target = f.roster.find((u) => u.id === e.target)
        if (!target) {
          const boss = e.target === tyrant?.id ? tyrant : e.target === overlord?.id ? overlord : undefined
          if (boss && boss.hp > 0 && e.team !== 2) this.epic(boss, e, offer)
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
            const name = hero(l, f, target.id) ?? side(l, target.team)
            const hp = percent(target)
            const tail = this.next(chases)
            const hunter = player(l, f, source.id, source.team)
            const runner = player(l, f, target.id, target.team)
            return [
              tx(l, '追擊', 'Chase', '追击'),
              join(l, tx(l, `${name}剩 ${hp}%，`, `${name} at ${hp}%.`, `${name}剩 ${hp}%，`), tail),
              'tense',
              join(l, this.rotation.pick(lines.chase)(l, hunter, runner, hp), tail),
            ]
          },
          e,
        )
      } else this.event(f, e, offer)
    }
    if (trade && f.time >= (this.cooldown.get('fight') ?? 0)) this.fight(f, trade, offer)
    if (best) {
      const { key, weight, team, copy, event } = best
      this.cooldown.set(key, f.time + categoryDelay)
      const [title, body, mood, spoken] = copy()
      return {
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
    return { id: this.synthetic++, time: f.time, priority: 0, ...this.lull(f) }
  }

  private event(f: Frame, e: GameEvent, offer: Offer) {
    const l = this.lang
    const name = () => hero(l, f, e.source) ?? side(l, e.team)
    const actor = () => player(l, f, e.source, e.team)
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
          const tail = this.next(ultimates)
          return [
            tx(l, '大招出手', 'Ultimate', '大招出手'),
            join(
              l,
              tx(l, `${name()}使出${skill}！`, `${name()} unleashes ${skill}!`, `${name()}使出${skill}！`),
              tail,
            ),
            'tense',
            join(l, this.rotation.pick(lines.cast)(l, actor(), skill), tail),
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
          return [
            tx(l, '大裝成形', 'Item complete', '大装成形'),
            join(
              l,
              tx(l, `${name()}合出${gear}。`, `${name()} finishes ${gear}.`, `${name()}合出${gear}。`),
              tail,
            ),
            'playful',
            join(l, this.rotation.pick(lines.buy)(l, actor(), gear), tail),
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
                    name() + '開始讀條，別被打斷！',
                    name() + ' starts recall. Don’t get clipped!',
                    name() + '开始读条，别被打断！',
                  )
                : heal
                  ? tx(l, name() + '緊急補血。', name() + ' pops a heal.', name() + '紧急补血。')
                  : tx(l, name() + '閃了！', name() + ' blinks!', name() + '闪了！'),
              tail,
            ),
            'shock',
            join(l, this.rotation.pick(action)(l, actor()), tail),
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
          const body = this.next(waves)
          return [
            tx(l, `第 ${e.amount} 波`, `Wave ${e.amount}`, `第 ${e.amount} 波`),
            body,
            'calm',
            join(
              l,
              tx(l, `第 ${e.amount} 波來了。`, `Here comes wave ${e.amount}.`, `第 ${e.amount} 波来了。`),
              body,
            ),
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
          const tail = this.next(jungle)
          const action = e.steal ? lines.steal : lines.clear
          return [
            hero(l, f, e.source) ?? tx(l, '野區', 'Jungle', '野区'),
            join(l, tr(l, camp), tail),
            'playful',
            join(l, this.rotation.pick(action)(l, actor(), what), e.steal ? this.next(campSteals) : tail),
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
              '下一波加派先鋒。單挑有了幫手。',
              'Vanguard next wave. So much for a duel.',
              '下一波加派先锋。单挑有了帮手。',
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

  private epic(u: Unit, e: GameEvent, offer: Offer) {
    const l = this.lang
    offer(
      'epic',
      4,
      e.team,
      () => {
        const boss = u.kind === 'tyrant' ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord')
        const hp = percent(u)
        const team = side(l, e.team)
        return [
          tx(l, '進攻' + boss, boss + ' under attack', '进攻' + boss),
          hp <= 30
            ? tx(
                l,
                `剩 ${hp}%，誰能搶到最後一下？`,
                `${hp}% left. Who gets the last hit?`,
                `剩 ${hp}%，谁能抢到最后一下？`,
              )
            : tx(
                l,
                `還有 ${hp}%，河道要熱鬧了。`,
                `${hp}% left. Keep an eye on the river.`,
                `还有 ${hp}%，河道要热闹了。`,
              ),
          'tense',
          join(
            l,
            tx(
              l,
              `${team}在打${boss}，還剩 ${hp}%！`,
              `${team} is on the ${boss}! ${hp}% left!`,
              `${team}在打${boss}，还剩 ${hp}%！`,
            ),
            this.next(epics),
          ),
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
    const attacker = () => player(l, f, e.source, e.team)
    const victim = () => player(l, f, anchor.id, anchor.team)
    if (n >= 3)
      offer(
        'fight',
        6,
        2,
        () => {
          const tail = this.next(fights)
          return [
            n >= 4
              ? tx(l, '團戰爆發', 'Teamfight', '团战爆发')
              : tx(l, '小規模團戰', 'Skirmish', '小规模团战'),
            join(l, tx(l, `${n} 人打成一團！`, `${n} heroes in the mix!`, `${n} 人打成一团！`), tail),
            'tense',
            join(l, this.rotation.pick(lines.fight)(l, attacker(), victim(), n), tail),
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
          return [
            tx(l, '激烈單挑', 'Duel heating up', '激烈单挑'),
            tail,
            'tense',
            join(l, this.rotation.pick(lines.duel)(l, attacker(), victim()), tail),
          ]
        },
        e,
      )
  }

  private lull(f: Frame): Aside {
    const l = this.lang
    if (f.time >= (this.cooldown.get('push') ?? 0)) {
      const push = this.push(f)
      if (push) {
        this.cooldown.set('push', f.time + categoryDelay)
        return push
      }
    }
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
    const leader = delta > 0 ? 0 : 1
    const gap = Math.abs(delta)
    const gold = rich && [rich.id, Math.round(rich.score.earned), delta].join('/')
    if (rich && gap && gold && this.lastGold !== gold && f.time >= (this.cooldown.get('gold') ?? 0)) {
      this.lastGold = gold
      this.cooldown.set('gold', f.time + categoryDelay)
      const amount = Math.round(rich.score.earned)
      const who = join(l, side(l, rich.team), hero(l, f, rich.id) ?? '')
      const earner = player(l, f, rich.id, rich.team)
      const team = side(l, leader)
      const tail = this.next(earnings)
      return {
        team: leader,
        title: join(l, side(l, leader), tx(l, `領先 ${gap} 金`, `leads by ${gap} gold`, `领先 ${gap} 金`)),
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
        mood: 'calm',
        spoken: join(
          l,
          tx(
            l,
            `${team}多了 ${gap} 金。${earner}已經賺了 ${amount} 金。`,
            `${team} is up ${gap} gold. ${earner} has earned ${amount}.`,
            `${team}多了 ${gap} 金。${earner}已经赚了 ${amount} 金。`,
          ),
          tail,
        ),
      }
    }
    if (star && f.time >= (this.cooldown.get('kda') ?? 0)) {
      const { kills, deaths, assists } = star.score
      const stats = [star.id, kills, deaths, assists].join('/')
      if (kills + assists > 0 && this.lastStats !== stats) {
        this.lastStats = stats
        this.cooldown.set('kda', f.time + categoryDelay)
        const who = player(l, f, star.id, star.team)
        const tail = this.next(scoreboard)
        return {
          team: star.team,
          title: join(l, side(l, star.team), hero(l, f, star.id) ?? '', tx(l, '戰績', 'KDA', '战绩')),
          body: join(
            l,
            tx(
              l,
              `${kills} 殺 ${deaths} 死 ${assists} 助攻。`,
              `${count(kills, 'kill')}, ${count(deaths, 'death')}, ${count(assists, 'assist')}.`,
              `${kills} 杀 ${deaths} 死 ${assists} 助攻。`,
            ),
            tail,
          ),
          mood: 'calm',
          spoken: join(
            l,
            tx(
              l,
              `${who}拿了 ${kills} 殺，${assists} 助攻，陣亡 ${deaths} 次。`,
              `${who} has ${count(kills, 'kill')} and ${count(assists, 'assist')} with ${count(deaths, 'death')}.`,
              `${who}拿了 ${kills} 杀，${assists} 助攻，阵亡 ${deaths} 次。`,
            ),
            tail,
          ),
        }
      }
    }
    if (f.time >= (this.cooldown.get('lane') ?? 0)) {
      const minions = f.units.filter((u) => u.hp > 0 && waveUnit(u))
      for (const a of minions) {
        const lane = laneName(l, a.lane)
        if (!lane || !minions.some((b) => b.team !== a.team && b.lane === a.lane && dist(a, b) <= 6)) continue
        this.cooldown.set('lane', f.time + categoryDelay)
        const body = this.rotation.pick(lines.meeting)(l, lane)
        return {
          team: 2,
          title: tx(l, '兵線觀察', 'Lane check', '兵线观察'),
          body,
          mood: 'calm',
          spoken: body,
        }
      }
    }
    const body = this.next(family)
    return { team: 2, title: tx(l, '奶氏家族', 'Tea break', '奶氏家族'), body, mood: 'playful', spoken: body }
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
        spoken: join(
          l,
          tx(
            l,
            `${who}有 ${count} 隻小兵壓到${goal}前了！`,
            `${who} has ${count} minions right at the ${goal}!`,
            `${who}有 ${count} 个小兵压到${goal}前了！`,
          ),
          tail,
        ),
      }
    }
  }
}
