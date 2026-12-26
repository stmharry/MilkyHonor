import { tr, tx } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import { dir, dist, dot } from '../sim/math.ts'
import type { Frame, GameEvent, Lang, Side, Words } from '../sim/types.ts'
import { lanes } from '../ui/words.ts'
import { CommentarySpeech } from './speech.ts'
import type { Callout, Highlight, Timeline } from './types.ts'

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Penta kill', '五杀'],
]
const exits: Words[] = [
  ['回泉水補個冰。', 'Back to the fountain for ice.', '回泉水补个冰。'],
  ['這杯算外帶。', 'Make that one to go.', '这杯算外带。'],
  ['復活倒數，免排隊。', 'Respawn timer. No appointment needed.', '复活倒数，免排队。'],
  ['吸管還插著。', 'Straw still in the cup.', '吸管还插着。'],
]
const solos: Words[] = [
  ['一人份，沒分杯。', 'Single serving. No sharing.', '一人份，没分杯。'],
  ['助攻欄，交白卷。', 'The assist column pleads the fifth.', '助攻栏，交白卷。'],
  ['一根吸管就夠。', 'One straw was plenty.', '一根吸管就够。'],
]
const towers: Words[] = [
  ['拆掉一座，視野開闊多了。', 'Lovely view. Used to be a tower.', '拆掉一座，视野开阔多了。'],
  ['前方施工完畢，請通行。', 'Roadworks complete. Lane open.', '前方施工完毕，请通行。'],
  ['原址適合開飲料店。', 'Great spot for a tea stand.', '原址适合开饮料店。'],
]
const waves: Words[] = [
  ['小兵出發，沒人請假。', 'Minions on the march. Perfect attendance.', '小兵出发，没人请假。'],
  [
    '兵線準時到班，防禦塔請簽收。',
    'Fresh wave. Delivery to the nearest tower.',
    '兵线准时到班，防御塔请签收。',
  ],
  [
    '小兵又來了。這次也沒帶回程票。',
    'More minions. Still no return tickets.',
    '小兵又来了。这次也没带回程票。',
  ],
]
const camps: Record<string, Words> = {
  red: ['拿到紅增益，這杯燙口。', 'Red buff. Served piping hot.', '拿到红增益，这杯烫口。'],
  blue: ['拿到藍增益，回魔續杯。', 'Blue buff. Free mana refills.', '拿到蓝增益，回魔续杯。'],
  sprite: ['收下河蟹，摸魚時間結束。', 'Crab caught slacking. Break over.', '收下河蟹，摸鱼时间结束。'],
  boar: ['收下奶豬，撲滿又重了。', 'Milk Boar down. Heavier piggy bank.', '收下奶猪，扑满又重了。'],
  wisp: ['收下奶精，茶色淡了點。', 'Cream Wisp down. Tea looks lighter.', '收下奶精，茶色淡了点。'],
}

function side(l: Lang, team: Side) {
  return team === 0
    ? tx(l, '藍方', 'Blue', '蓝方')
    : team === 1
      ? tx(l, '紅方', 'Red', '红方')
      : tx(l, '野區', 'Jungle', '野区')
}

// Both the ticker and speech use only catalogue names, never player input.
function hero(l: Lang, f: Frame, id: number) {
  const key = f.roster.find((u) => u.id === id)?.hero
  return key && Object.hasOwn(heroes, key) ? tr(l, heroes[key].name) : undefined
}

export class Reporter {
  private calls: Callout[] = []
  private cursor = 0
  private previous = -Infinity
  private seen = new Set<number>()
  private rotation = new Map<Words[], number>()
  private ambientAt = new Map<string, number>()

  constructor(
    private lang: Lang,
    private speech = new CommentarySpeech(lang),
  ) {}

  get voiceMode() {
    return this.speech.mode
  }
  get available() {
    return this.speech.available
  }
  get voice() {
    return this.speech.voice
  }
  setVoice(enabled: boolean, welcome = false) {
    this.speech.setVoice(enabled)
    if (enabled && welcome && this.calls[0]) this.speech.speak(this.calls[0], 0)
  }
  dispose() {
    this.setVoice(false)
  }

  update(frame: Frame, timeline: Timeline): readonly Callout[] {
    const l = this.lang
    let best: Callout | undefined
    let rank = -1
    const record = (call: Callout, weight = call.priority) => {
      this.calls.push(call)
      if (call.time >= this.previous && frame.time - call.time < 1 && weight >= rank) {
        best = call
        rank = weight
      }
    }
    if (!this.calls.length) {
      record({
        id: 0,
        time: 0,
        team: 2,
        priority: 0,
        title: tx(l, '奶蛙開播', 'Honor of Milky', '奶蛙开播'),
        body: tx(
          l,
          '歡迎入座。敲碎對面的水晶，別敲自己的。',
          'Welcome. Crack their crystal. Mind yours.',
          '欢迎入座。敲碎对面的水晶，别敲自己的。',
        ),
      })
    }

    // Consume only the new suffix of the cumulative delayed timeline. Preserve
    // the original event IDs so report chart pins can link to these lines.
    let finish: Callout | undefined
    while (this.cursor < timeline.events.length) {
      const e = timeline.events[this.cursor]
      if (e.time > frame.time) break
      this.cursor++
      if (this.seen.has(e.id)) continue
      this.seen.add(e.id)
      const call = this.highlight(frame, e)
      if (e.type === 'end') finish = call
      else if (call) record(call, e.ace ? 4 : call.priority)
    }
    // The final gold sample can flag a lead change on the same tick.
    if (finish) record(finish, 5)
    const last = this.calls.at(-1)!
    if (frame.winner === null && (this.calls.length === 1 || frame.time - last.time >= 10)) {
      const aside = this.ambient(frame)
      if (aside) record(aside)
    }
    // A mid-game join restores the written record silently.
    if (best && (this.previous >= 0 || frame.time < 1)) this.speech.speak(best, rank)
    this.previous = frame.time
    return this.calls
  }

  private next(lines: Words[]) {
    const i = this.rotation.get(lines) ?? 0
    this.rotation.set(lines, (i + 1) % lines.length)
    return tr(this.lang, lines[i])
  }

  private killLine(e: Highlight) {
    const l = this.lang
    if (e.ace) return tx(l, '全桌回泉水。', 'Table for five at the fountain.', '全桌回泉水。')
    if (e.first) return tx(l, '第一杯，還沒封膜。', 'First cup. Lid still off.', '第一杯，还没封膜。')
    if (e.ambush) return tx(l, '草會咬人。', 'The grass bites.', '草会咬人。')
    if (e.multi === 2) return tx(l, '第二杯不用等。', 'No wait for the second cup.')
    return this.next(e.solo ? solos : exits)
  }

  private highlight(f: Frame, e: Highlight): Callout | undefined {
    const l = this.lang
    const { id, time, team } = e
    const who = side(l, team)
    const call = (priority: number, title: string, body: string) => ({
      id,
      time,
      team,
      priority,
      title: who + ' · ' + title,
      body,
    })

    if (e.type === 'kill') {
      const labels: string[] = []
      if (e.first) labels.push(tx(l, '一血', 'First blood'))
      if (Number.isInteger(e.multi) && e.multi && e.multi >= 2)
        labels.push(tr(l, combos[Math.min(e.multi, 5) - 2]))
      if (e.ace) labels.push(tx(l, '團滅', 'Ace', '团灭'))
      if (e.streak && Number.isInteger(e.streak) && e.streak >= 3)
        labels.push(tx(l, e.streak + ' 連殺', e.streak + ' kill streak', e.streak + ' 连杀'))
      if (e.solo) labels.push(tx(l, '單殺', 'Solo kill', '单杀'))
      if (e.ambush) labels.push(tx(l, '草叢伏擊', 'Brush ambush', '草丛伏击'))
      let attacker = hero(l, f, e.source) ?? who
      let victim = hero(l, f, e.target) ?? tx(l, '對手', 'a rival', '对手')
      if (attacker === victim && e.team !== 2) {
        const separator = l === 'en' ? ' ' : ''
        attacker = who + separator + attacker
        victim = side(l, e.team === 0 ? 1 : 0) + separator + victim
      }
      const action = tx(
        l,
        attacker + '擊倒' + victim + '。',
        attacker + ' drops ' + victim + '. ',
        attacker + '击倒' + victim + '。',
      )
      return call(
        e.ace || e.first || (e.multi ?? 0) >= 3 ? 3 : labels.length ? 2 : 1,
        labels.join(' · ') || tx(l, '擊殺', 'Kill', '击杀'),
        action + this.killLine(e),
      )
    }
    if (e.type === 'tower' && e.tag !== 'crystal') {
      const lane = f.units.find((u) => u.id === e.target)?.lane
      const road = lane && Object.hasOwn(lanes, lane) ? tr(l, lanes[lane]) : ''
      return call(
        2,
        tx(l, road + '破塔', (road ? road + ' ' : '') + 'Tower down', road + '破塔'),
        this.next(towers),
      )
    }
    if (e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord')) {
      const tyrant = e.tag === 'tyrant'
      const boss = tyrant ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord')
      const title = e.steal
        ? tx(l, '搶下' + boss, boss + ' steal', '抢下' + boss)
        : tx(l, '拿下' + boss, boss + ' secured')
      return call(
        e.steal ? 3 : 2,
        title,
        e.steal
          ? tx(l, '別人排隊，這邊取餐。', 'Someone else stood in line.', '别人排队，这边取餐。')
          : tyrant
            ? tx(l, '全隊加料，不另收費。', 'Extra toppings for the whole team.', '全队加料，不另收费。')
            : tx(l, '三路先鋒，外送出單。', 'Vanguards ordered for all three lanes.', '三路先锋，外送出单。'),
      )
    }
    if (e.type === 'effect' && e.tag === 'lead') {
      const gold = Math.abs(e.swing ?? 0)
      return call(
        e.comeback ? 3 : 2,
        e.comeback ? tx(l, '逆轉', 'Comeback', '逆转') : tx(l, '經濟反超', 'Lead change', '经济反超'),
        tx(
          l,
          `領先 ${gold} 金。帳本請翻面。`,
          `Up ${gold} gold. Turn the ledger over.`,
          `领先 ${gold} 金。账本请翻面。`,
        ),
      )
    }
    if (e.type === 'end')
      return call(
        3,
        tx(l, '勝利', 'Victory', '胜利'),
        tx(
          l,
          '水晶碎了。碎冰不加價。',
          'Crystal shattered. Crushed ice is on the house.',
          '水晶碎了。碎冰不加价。',
        ),
      )
  }

  private ambient(f: Frame): Callout | undefined {
    for (let i = f.events.length - 1; i >= 0; i--) {
      const e = f.events[i]
      if (e.time <= this.previous || f.time - e.time >= 1) break
      if (e.time > f.time) continue
      const key = e.type === 'objective' ? (e.tag ?? 'camp') : e.type
      if (e.time - (this.ambientAt.get(key) ?? -Infinity) < 30) continue
      const line = this.aside(f, e)
      if (line) {
        this.ambientAt.set(key, e.time)
        return { id: e.id, time: e.time, team: e.type === 'wave' ? 2 : e.team, priority: 0, ...line }
      }
    }
  }

  private aside(f: Frame, e: GameEvent) {
    const l = this.lang
    if (e.type === 'wave' && Number.isInteger(e.amount))
      return {
        title: tx(l, `第 ${e.amount} 波`, `Wave ${e.amount}`, `第 ${e.amount} 波`),
        body: this.next(waves),
      }
    if (e.type === 'objective' && e.tag && Object.hasOwn(camps, e.tag))
      return {
        title: side(l, e.team) + ' · ' + (hero(l, f, e.source) ?? tx(l, '野區', 'Jungle', '野区')),
        body: tr(l, camps[e.tag]),
      }
    if (e.type === 'rune' && e.tag === 'rally')
      return {
        title: side(l, e.team) + ' · ' + tx(l, '先鋒符文', 'Rally rune', '先锋符文'),
        body: tx(
          l,
          '下一波加派先鋒。單挑有了幫手。',
          'Vanguard next wave. So much for a duel.',
          '下一波加派先锋。单挑有了帮手。',
        ),
      }
    if (e.type !== 'hit') return
    const runner = f.roster.find((u) => u.id === e.target)
    if (!runner?.moving || runner.hp <= 0 || runner.hp > runner.stats.hp * 0.22) return
    const pursuer = f.roster.find((u) => u.id === e.source)
    if (!pursuer?.moving || pursuer.hp <= 0 || pursuer.team === runner.team || dist(pursuer, runner) > 9)
      return
    const away = dir(pursuer, runner)
    if (dot(away, runner.dir) <= 0 || dot(away, pursuer.dir) <= 0) return
    const hp = Math.ceil((runner.hp / runner.stats.hp) * 100)
    const name = hero(l, f, runner.id) ?? side(l, runner.team)
    return {
      title: side(l, e.team) + ' · ' + tx(l, '追擊', 'Chase', '追击'),
      body: tx(
        l,
        `${name}剩 ${hp}%，捧著杯底跑。`,
        `${name} at ${hp}%. Running on the last sip.`,
        `${name}剩 ${hp}%，捧着杯底跑。`,
      ),
    }
  }
}
