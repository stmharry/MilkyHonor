import { tr, tx } from '../i18n.ts'
import { shutdownBounty } from '../sim/bounty.ts'
import { delayedEvent, delayedLead } from './delayed.ts'
import { Booth } from './booth.ts'
import type { Beat } from './copy/booth.ts'
import { baseCue, bossCue, comebackCue, killCue } from './copy/fight.ts'
import { FieldInsights } from './field-insights.ts'
import { FightHits } from './fight-cues.ts'
import { report } from '../meta/report.ts'
import type { Frame, Lang, Words } from '../sim/types.ts'
import { laneName, LiveCommentary, player, side } from './analysis.ts'
import {
  aces,
  ambush,
  bossSteals,
  comebacks,
  exits,
  firstBlood,
  leadChanges,
  multiKills,
  overlords,
  shutdowns,
  solos,
  towers,
  tyrants,
  victories,
  welcomes,
} from './banter.ts'
import { broadcastMode, shrineName } from './aram.ts'
import * as aram from './copy/aram.ts'
import { Headlines } from './headlines.ts'
import { castName } from './names.ts'
import { baseAlarm, perfect, revenge, Rivalries, rivalry } from './drama.ts'
import { Delivery } from './variety.ts'
import { aceRank, CommentarySpeech, victoryRank } from './speech.ts'
import type { BoothStyle, Callout, Highlight, Mood, Timeline } from './types.ts'

const combos: Words[] = [
  ['雙殺', 'Double kill', '双杀'],
  ['三殺', 'Triple kill', '三杀'],
  ['四殺', 'Quadra kill', '四杀'],
  ['五殺', 'Penta kill', '五杀'],
]
type Cue = { call: Callout; beat?: Beat; aside?: string; kill?: boolean }
export class Reporter {
  private booth: Booth
  private field: FieldInsights
  private hits: FightHits
  private fallen = new Map<number, number>()
  private lead = 0
  private sample = 0
  private calls: Callout[] = []
  private cursor = 0
  private previous = -Infinity
  private nextShrine = 0
  private seen = new Set<number>()
  private live: LiveCommentary
  private headlines: Headlines
  private duels = new Rivalries()
  private delivery: Delivery

  constructor(
    private lang: Lang,
    private speech = new CommentarySpeech(lang),
    seed = 0,
    style: BoothStyle = 'auto',
  ) {
    this.booth = new Booth(lang, seed, style)
    this.field = new FieldInsights(lang, seed)
    this.hits = new FightHits(lang)
    this.live = new LiveCommentary(lang, seed)
    this.headlines = new Headlines(lang, seed)
    this.delivery = new Delivery(lang, seed)
  }

  get floor() {
    return this.speech.floor
  }
  setStyle(style: BoothStyle) {
    this.booth.selection = style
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
    const fights: Callout[] = []
    const record = ({ call, beat, aside, kill }: Cue, weight = call.priority) => {
      this.booth.arrange(call, beat, aside, kill)
      this.calls.push(call)
      if (call.time < this.previous || frame.time - call.time >= 1) return
      if (call.fight) fights.push(call)
      if (weight >= rank) {
        best = call
        rank = weight
      }
    }
    if (!this.calls.length) {
      const title =
        frame.mode === 'aram' ? broadcastMode(l, frame.mode) : tx(l, '奶蛙開播', 'Honor of Naiwa', '奶蛙开播')
      const body = this.live.next(frame.mode === 'aram' ? aram.openings : welcomes)
      record({
        beat: 'open',
        call: {
          id: 0,
          time: 0,
          team: 2,
          priority: 0,
          title,
          body,
          mood: 'calm',
          spoken: this.headlines.join(title + tx(l, '。', '.'), body),
        },
      })
    }

    // Consume only the new suffix of the cumulative delayed timeline. Preserve
    // the original event IDs so report chart pins can link to these lines.
    const before = this.calls.length
    const hits = frame.winner === null ? this.hits.read(frame, this.previous) : []
    // The simulator orders hits and highlights by ID within a tick. Tape
    // appends its own negative-ID gold sample after all of those events.
    const recordHits = (until?: Highlight, live?: Callout) => {
      while (hits.length) {
        const hit = hits[0]
        if (
          until &&
          (hit.time > until.time || (hit.time === until.time && until.id > 0 && hit.id > until.id))
        )
          break
        hits.shift()
        if (this.seen.has(hit.id)) continue
        this.seen.add(hit.id)
        // Preserve the desk's original chase and boss scripts, including
        // their partner's aside, when the same hit already won that slot.
        if (live?.id === hit.id && (live.topic === 'epic' || live.topic === 'chase')) {
          live.fight = hit.fight
          record({ call: live, aside: this.live.aside })
        } else record({ call: hit })
      }
    }
    let finish: Cue | undefined
    while (this.cursor < timeline.events.length) {
      const e = timeline.events[this.cursor]
      if (e.time > frame.time) break
      this.cursor++
      if (this.seen.has(e.id)) continue
      this.seen.add(e.id)
      // Read only gold samples that were visible at the time of this play.
      while (this.sample < timeline.gold.length && timeline.gold[this.sample].time <= e.time) {
        const { blue, red } = timeline.gold[this.sample++]
        this.lead = blue - red
      }
      const cue = this.highlight(frame, e)
      if (cue) recordHits(e)
      if (e.type === 'end') finish = cue
      else if (cue?.call.topic === 'shrine') {
        // Preserve every pickup for the report, but give simultaneous heals
        // one voice slot and never interrupt a recent play.
        if (e.time >= this.nextShrine && e.time - this.calls.at(-1)!.time >= 2) {
          this.nextShrine = e.time + 12
          record(cue)
        } else this.calls.push(cue.call)
      } else if (cue) record(cue, e.ace ? aceRank : cue.kill ? Math.max(2, cue.call.priority) : cue.call.priority)
    }
    // The final gold sample can flag a lead change on the same tick.
    if (finish) record(finish, victoryRank)
    const last = this.calls.at(-1)!
    if (frame.winner === null && !finish) {
      const open = before === this.calls.length
      const insight = this.field.update(frame, this.booth.style, open && !hits.length, frame.time - last.time)
      const live = this.live.update(frame, last.time, open && !insight, this.seen, last.priority === 0)
      const aside = insight ?? live
      if (hits.length) recordHits(undefined, live)
      else if (aside) {
        this.seen.add(aside.id)
        record({ call: aside, aside: insight ? undefined : this.live.aside })
      }
    }
    // A mid-game join restores the written record silently.
    if (best && (this.previous >= 0 || frame.time < 1)) {
      // Only adopt a prepared line for the exact highlight that won this
      // visible frame. Preserve seeded copy and history on the ticker.
      const event = this.speech.delayed && delayedEvent(frame, timeline)
      const prepared = event && event.id === best.id && delayedLead(l, frame, event)
      if (prepared) this.speech.speak(best, rank, fights, prepared)
      else if (fights.length) this.speech.speak(best, rank, fights)
      else this.speech.speak(best, rank)
    }
    this.previous = frame.time
    return this.calls
  }

  private killLine(e: Highlight) {
    if (e.first) return this.live.next(firstBlood, e.id)
    if (e.multi && Number.isInteger(e.multi) && e.multi >= 2)
      return this.live.next(multiKills[Math.min(e.multi, 5) - 2])
    if (e.ace) return this.live.next(aces)
    if (e.shutdown) return this.live.next(shutdowns)
    return this.live.next(e.ambush ? ambush : e.solo ? solos : exits)
  }

  private highlight(f: Frame, e: Highlight): Cue | undefined {
    const l = this.lang
    const { id, time, team } = e
    const who = side(l, team)
    const trailing = team !== 2 && (team ? -this.lead : this.lead) > (f.mode === 'duel' ? 300 : 850)
    const cue = (
      beat: Beat,
      priority: number,
      title: string,
      body: string,
      mood: Mood,
      spoken: string,
      aside?: string,
    ): Cue => ({
      call: { id, time, team, priority, title: who + ' · ' + title, body, mood, spoken },
      beat,
      aside,
    })

    if (f.mode === 'aram' && e.type === 'rune' && e.tag === 'shrine') {
      const line = this.live.pickup(player(l, f, e.source) ?? who)
      const pickup = cue('rune', 1, shrineName(l), line, 'calm', line)
      pickup.call.topic = 'shrine'
      return pickup
    }
    if (e.type === 'kill') {
      const { payback, together, count } = this.duels.note(f, e)
      const labels: string[] = []
      if (e.first) labels.push(tx(l, '一血', 'First blood'))
      const multi =
        Number.isInteger(e.multi) && e.multi && e.multi >= 2 ? tr(l, combos[Math.min(e.multi, 5) - 2]) : ''
      if (multi) labels.push(multi)
      if (e.ace) labels.push(tx(l, '團滅', 'Ace', '团灭'))
      const shutdown = e.shutdown && Number.isInteger(e.shutdown) && e.shutdown >= 3
      if (shutdown)
        labels.push(
          tx(
            l,
            '終結 ' + e.shutdown + ' 連殺',
            'Shutdown at ' + e.shutdown + ' kills',
            '终结 ' + e.shutdown + ' 连杀',
          ),
        )
      const run = Number.isInteger(e.streak) ? (e.streak ?? 0) : 0
      if (run >= 6) labels.push(tx(l, '天下無雙', 'Godlike', '天下无双'))
      else if (run >= 4) labels.push(tx(l, '勢不可擋', 'Unstoppable', '势不可挡'))
      if (e.flawless && run >= 4) labels.push(tx(l, '零陣亡', 'Deathless', '零阵亡'))
      if (payback) labels.push(tx(l, '復仇成功', 'Revenge', '复仇成功'))
      const faceOff = together && (count === 1 || (count ?? 0) % 3 === 0) && !payback
      if (faceOff) labels.push(tx(l, '真人對決', 'Head-to-head', '真人对决'))
      const bonus = shutdown ? (e.bounty ?? shutdownBounty(e.shutdown)) : 0
      if (bonus > 0) labels.push(tx(l, `懸賞 +${bonus} 金`, `+${bonus} bounty gold`, `悬赏 +${bonus} 金`))
      const medals = labels.join(' · ')
      if (e.streak && Number.isInteger(e.streak) && e.streak >= 3)
        labels.push(tx(l, e.streak + ' 連殺', e.streak + ' kill streak', e.streak + ' 连杀'))
      if (e.solo) labels.push(tx(l, '單殺', 'Solo kill', '单杀'))
      if (e.ambush) labels.push(tx(l, '草叢伏擊', 'Brush ambush', '草丛伏击'))
      const attacker = player(l, f, e.source) ?? who
      const victim = player(l, f, e.target) ?? tx(l, '對手', 'a rival', '对手')
      const action = tx(
        l,
        attacker + '擊倒' + victim + '。',
        attacker + ' drops ' + victim + '. ',
        attacker + '击倒' + victim + '。',
      )
      const big = e.ace || (e.multi ?? 0) >= 2 || run >= 4 || payback
      const repeat = time - (this.fallen.get(e.target) ?? -Infinity) < 28
      this.fallen.set(e.target, time)
      const beat = e.ace
        ? 'ace'
        : (e.multi ?? 0) >= 2
          ? 'multi'
          : e.first
            ? 'first'
            : shutdown
              ? 'shutdown'
              : payback
                ? 'revenge'
                : e.ambush
                  ? 'ambush'
                  : 'kill'
      const mood = trailing || repeat ? 'somber' : e.ambush ? 'tense' : 'calm'
      const award =
        medals ||
        (e.ambush
          ? tx(l, '草叢伏擊', 'Brush ambush', '草丛伏击')
          : e.streak && e.streak >= 3
            ? tx(l, e.streak + '連殺', e.streak + ' kill streak', e.streak + '连杀')
            : e.solo
              ? tx(l, '單殺', 'Solo kill', '单杀')
              : '')
      const hero = f.roster.find((u) => u.id === e.source)?.hero
      const signature = this.delivery.signature(hero, 'kill')
      const tail =
        signature ??
        (payback
          ? this.live.next(revenge)
          : faceOff
            ? this.live.next(rivalry)
            : e.flawless && run >= 4
              ? this.live.next(perfect)
              : f.mode === 'aram'
                ? this.live.next(e.ace ? aram.aces : aram.picks)
                : this.killLine(e))
      const play = cue(
        beat,
        big || e.first || shutdown ? 3 : labels.length || together ? 2 : 1,
        labels.join(' · ') || tx(l, '擊殺', 'Kill', '击杀'),
        action + tail,
        mood,
        this.headlines.kill(attacker, victim, award, tail, mood, !!signature),
        tail,
      )
      if ((e.multi ?? 0) >= 3 || (e.shutdown ?? 0) >= 4) play.call.peak = true
      play.call.fight = killCue(l, e, attacker, victim, multi, !!shutdown)
      play.kill = true
      return play
    }
    if (e.type === 'tower' && e.tag !== 'crystal') {
      const tower = f.units.find((u) => u.id === e.target)
      const actor = player(l, f, e.source) ?? who
      if (f.mode === 'aram' && tower?.kind === 'tower') {
        const inner = tower.tier === 2
        const title = inner
          ? tx(l, '水晶暴露', 'Base exposed', '水晶暴露')
          : tx(l, '中路外塔告破', 'Mid outer tower down', '中路外塔告破')
        const line = inner
          ? tx(
              l,
              `${actor}拆掉最後一座塔，直通水晶！`,
              `${actor} takes the last tower! The crystal is exposed!`,
              `${actor}拆掉最后一座塔，直通水晶！`,
            )
          : tx(
              l,
              `${actor}推掉外塔，只剩一座塔守著水晶。`,
              `${actor} takes the outer tower. Just one tower guards the crystal now.`,
              `${actor}推掉外塔，只剩一座塔守着水晶。`,
            )
        const play = cue(
          inner ? 'base' : 'tower',
          inner ? 3 : 2,
          title,
          line,
          trailing ? 'somber' : 'calm',
          line,
        )
        if (inner) play.call.fight = baseCue(l, e, actor)
        return play
      }
      const lane = tower?.lane
      const road = laneName(l, lane)
      const base = tower?.kind === 'tower' && (tower.tier === 3 || f.mode === 'duel')
      const tail = this.live.next(base ? baseAlarm : towers)
      const line = this.headlines.tower(actor, road, tail)
      const play = cue(
        base ? 'base' : 'tower',
        base ? 3 : 2,
        base
          ? tx(l, '高地告急', 'Base exposed', '高地告急')
          : tx(l, road + '破塔', (road ? road + ' ' : '') + 'Tower down', road + '破塔'),
        line,
        trailing ? 'somber' : 'calm',
        line,
        tail,
      )
      if (base) play.call.fight = baseCue(l, e, actor)
      return play
    }
    if (f.mode !== 'aram' && e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord')) {
      const tyrant = e.tag === 'tyrant'
      const boss = tyrant ? tx(l, '暴君', 'Tyrant') : tx(l, '主宰', 'Overlord')
      const title = e.steal
        ? tx(l, '搶下' + boss, boss + ' steal', '抢下' + boss)
        : tx(l, '拿下' + boss, boss + ' secured')
      const tail = this.live.next(e.steal ? bossSteals : tyrant ? tyrants : overlords)
      const actor = player(l, f, e.source) ?? who
      const line = this.headlines.objective(actor, boss, !!e.steal, tail)
      const play = cue(e.steal ? 'steal' : 'boss', e.steal ? 3 : 2, title, line, 'calm', line, tail)
      play.call.fight = bossCue(l, e, actor, boss)
      return play
    }
    if (e.type === 'effect' && e.tag === 'lead') {
      const gold = Math.abs(e.swing ?? 0)
      const tail = this.live.next(f.mode === 'aram' ? aram.lead : e.comeback ? comebacks : leadChanges)
      const play = cue(
        e.comeback ? 'comeback' : 'lead',
        e.comeback ? 3 : 2,
        e.comeback ? tx(l, '逆轉', 'Comeback', '逆转') : tx(l, '經濟反超', 'Lead change', '经济反超'),
        this.headlines.join(
          tx(l, '領先 ' + gold + ' 金。', 'Up ' + gold + ' gold.', '领先 ' + gold + ' 金。'),
          tail,
        ),
        'analytic',
        this.headlines.lead(who, gold, !!e.comeback, tail),
        tail,
      )
      if (e.comeback) play.call.fight = comebackCue(l, who)
      return play
    }
    if (e.type === 'end') {
      let credit = ''
      if (f.mode === 'duel') {
        const winner = f.roster.find((u) => u.team === f.winner)
        const name = winner && castName(l, winner)
        if (name) credit = tx(l, `${name}贏得這場單挑！`, `${name} wins the Duel!`, `${name}赢得这场单挑！`)
      } else {
        const mvp = report(f, f.roster[0]?.id)?.players.find((p) => p.team === team && p.medal === 'MVP')
        const name = mvp && player(l, f, mvp.id)
        if (name) credit = tx(l, `本場 MVP 是${name}！`, `MVP goes to ${name}!`, `本场 MVP 是${name}！`)
      }
      const victory =
        f.mode === 'aram'
          ? tx(
              l,
              '水晶碎了，這座橋是他們的了！',
              'The crystal falls! The bridge is theirs!',
              '水晶碎了，这座桥是他们的了！',
            )
          : this.live.next(victories)
      const body = this.headlines.join(credit, victory)
      const spoken =
        f.mode === 'duel' && credit ? tx(l, `${who}的${body}`, `${who}’s ${body}`) : this.headlines.win(who, body)
      return cue('end', 3, tx(l, '勝利', 'Victory', '胜利'), body, 'calm', spoken, victory)
    }
  }
}
