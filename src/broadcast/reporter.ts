import { tr, tx } from '../i18n.ts'
import type { Frame, Lang, Words } from '../sim/types.ts'
import { hero, laneName, LiveCommentary, side } from './analysis.ts'
import { ambush, exits, firstBlood, multiKills, solos, towers } from './banter.ts'
import { CommentarySpeech } from './speech.ts'
import type { Callout, Highlight, Timeline } from './types.ts'

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Penta kill', '五杀'],
]
export class Reporter {
  private calls: Callout[] = []
  private cursor = 0
  private previous = -Infinity
  private seen = new Set<number>()
  private live: LiveCommentary

  constructor(
    private lang: Lang,
    private speech = new CommentarySpeech(lang),
  ) {
    this.live = new LiveCommentary(lang)
  }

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
    const before = this.calls.length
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
    if (frame.winner === null && !finish) {
      const aside = this.live.update(frame, last.time, before === this.calls.length, this.seen)
      if (aside) {
        this.seen.add(aside.id)
        record(aside)
      }
    }
    // A mid-game join restores the written record silently.
    if (best && (this.previous >= 0 || frame.time < 1)) this.speech.speak(best, rank)
    this.previous = frame.time
    return this.calls
  }

  private killLine(e: Highlight) {
    if (e.first) return this.live.next(firstBlood, e.id)
    if (e.multi && Number.isInteger(e.multi) && e.multi >= 2)
      return this.live.next(multiKills[Math.min(e.multi, 5) - 2])
    if (e.ace) return tx(this.lang, '全桌回泉水。', 'Table for five at the fountain.', '全桌回泉水。')
    return this.live.next(e.ambush ? ambush : e.solo ? solos : exits)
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
        e.ace || e.first || (e.multi ?? 0) >= 2 ? 3 : labels.length ? 2 : 1,
        labels.join(' · ') || tx(l, '擊殺', 'Kill', '击杀'),
        action + this.killLine(e),
      )
    }
    if (e.type === 'tower' && e.tag !== 'crystal') {
      const lane = f.units.find((u) => u.id === e.target)?.lane
      const road = laneName(l, lane)
      return call(
        2,
        tx(l, road + '破塔', (road ? road + ' ' : '') + 'Tower down', road + '破塔'),
        this.live.next(towers),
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
}
