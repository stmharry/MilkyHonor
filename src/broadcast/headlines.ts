import { tr, tx } from '../i18n.ts'
import type { Lang, Words } from '../sim/types.ts'
import { Rotation } from './rotation.ts'
import type { Mood } from './types.ts'

// A kill confirms credit, but says nothing about the weapon, margin or bounty.
const actions: Words[] = [
  ['{a}收掉{b}。', '{a} drops {b}.', '{a}收掉了{b}。'],
  ['{a}把{b}送回泉水。', '{a} sends {b} back to spawn.', '{a}把{b}送回泉水。'],
  ['{a}這一下，帶走{b}。', '{a} finishes off {b}.', '{a}这一下，带走了{b}。'],
  ['{b}沒撐住，{a}拿到擊殺。', '{b} goes down. Credit to {a}.', '{b}没扛住，{a}拿到人头。'],
  ['{a}擊倒了{b}。', '{a} takes out {b}.', '{a}击倒了{b}。'],
  ['{a}出手，{b}倒地。', '{a} strikes and {b} goes down.', '{a}出手，{b}倒了。'],
  ['{b}要等復活了，這分給{a}。', '{b} is out. One for {a}.', '{b}得等复活了，这分归{a}。'],
  ['{a}抓到機會，收下{b}。', '{a} finds the kill on {b}.', '{a}抓住机会，收下{b}。'],
  ['{b}倒了，擊殺算在{a}身上。', '{b} falls. The kill goes to {a}.', '{b}倒了，人头算在{a}身上。'],
  ['{a}收尾，送走{b}。', '{a} puts {b} away.', '{a}来收尾，带走了{b}。'],
  ['這一波，{a}擊殺了{b}。', '{a} gets the better of {b}.', '这一波，{a}击杀了{b}。'],
  ['{a}拿到人頭，{b}先休息。', '{a} gets the kill. A break for {b}.', '{a}拿到人头，{b}先歇一会儿。'],
  ['這次是{a}帶走{b}。', 'This time it’s {a} taking down {b}.', '这次是{a}带走了{b}。'],
  ['{b}回泉水，{a}記上一分。', '{b} heads back to spawn. A kill for {a}.', '{b}回泉水，{a}记上一分。'],
  ['{a}收得漂亮，{b}倒了。', 'Nice finish from {a} to take down {b}.', '{a}收得漂亮，{b}倒下了。'],
  ['這一回合，{a}送走{b}。', 'That round goes to {a} over {b}.', '这一回合，{a}送走了{b}。'],
  ['{b}倒在{a}手上。', '{b} falls to {a}.', '{b}倒在了{a}手上。'],
  ['{b}想活下來，{a}沒答應。', '{a} shuts the door on {b}.', '{b}想活下来，{a}没答应。'],
  ['{b}血條見底，{a}收尾。', '{b} is down, with {a} getting the kill.', '{b}血条见底，{a}收尾。'],
  ['{a}點名，{b}讀秒。', '{a} puts {b} on the respawn timer.', '{a}点名，{b}读秒。'],
]
const tower: Words[] = [
  ['{a}拆掉了{b}塔。', '{a} takes down the {b} tower.', '{a}拆掉了{b}塔。'],
  ['{b}塔倒了，這座算{a}的。', 'The {b} tower falls to {a}.', '{b}塔倒了，这座算{a}的。'],
  ['{a}往前推，{b}掉了一座塔。', '{a} pushes down the {b} tower.', '{a}往前推，{b}掉了一座塔。'],
  ['看一下{b}，{a}把塔拆了。', 'Over in {b} lane, {a} takes a tower.', '看一眼{b}，{a}把塔拆了。'],
  ['{b}這座塔，讓{a}推掉了。', 'That’s a {b} tower for {a}.', '{b}这座塔，被{a}推掉了。'],
  ['{a}拿下{b}這座塔。', '{a} brings down a tower in {b} lane.', '{a}拿下了{b}这座塔。'],
]
const steal: Words[] = [
  ['{a}搶到{b}了！', '{a} steals the {b}!', '{a}抢到了{b}！'],
  ['誰搶到{b}？是{a}。', 'Who got the {b}? {a} stole it.', '谁抢到了{b}？是{a}。'],
  ['{b}被{a}搶走了。', 'The {b} gets stolen by {a}.', '{b}被{a}抢走了。'],
  ['最後一下，{a}搶下{b}！', 'On the last hit, {a} steals the {b}!', '最后一下，{a}抢下了{b}！'],
]
const secure: Words[] = [
  ['{a}拿下{b}。', '{a} secures the {b}.', '{a}拿下{b}。'],
  ['{b}倒了，這隻歸{a}。', 'The {b} goes to {a}.', '{b}倒了，这只归{a}。'],
  ['{a}收掉了{b}。', '{a} finishes off the {b}.', '{a}收掉了{b}。'],
  ['河道這邊，{a}打掉了{b}。', 'In the river, {a} takes the {b}.', '河道这边，{a}打掉了{b}。'],
  ['{b}這個尾刀，{a}補到了。', '{a} gets the last hit on the {b}.', '{b}的最后一下，{a}补到了。'],
  ['這隻{b}，{a}收下了。', 'That’s the {b} for {a}.', '这只{b}，{a}收下了。'],
]
const lead: Words[] = [
  ['{a}超前了，現在多出{b}金。', '{a} goes ahead by {b} gold.', '{a}反超了，现在多出{b}金币。'],
  ['看一下經濟，{a}領先{b}金。', 'Check the gold. {a} is up by {b}.', '看一眼经济，{a}领先{b}金币。'],
  ['現在換{a}領先，差距是{b}金。', 'The lead changes hands. {a} is up {b} gold.', '现在换{a}领先，相差{b}金币。'],
  ['{a}反超，領先{b}金。', '{a} pulls ahead by {b} gold.', '{a}反超，领先{b}金币。'],
  ['算一下，{a}現在多了{b}金。', 'Make that a lead of {b} gold for {a}.', '算下来，{a}现在多了{b}金币。'],
  ['差了{b}金，跑在前面的是{a}。', 'The gap is {b} gold, with {a} out in front.', '差了{b}金币，走在前面的是{a}。'],
]
const win: Words[] = [
  ['{a}贏了。', '{a} wins.', '{a}赢了。'],
  ['拿下比賽的是{a}。', 'The match goes to {a}.', '拿下比赛的是{a}。'],
  ['恭喜{a}，這局拿下了。', '{a} takes the game.', '恭喜{a}，这局拿下了。'],
  ['比賽結束，{a}獲勝。', 'That’s game. Victory for {a}.', '比赛结束，{a}获胜。'],
]
const formats = ['direct', 'medal', 'short', 'direct', 'direct'] as const

export class Headlines {
  private bag: Rotation
  constructor(
    private lang: Lang,
    seed: number,
  ) {
    this.bag = new Rotation(seed)
  }

  join(...parts: string[]) {
    return parts.filter(Boolean).join(this.lang === 'en' ? ' ' : '')
  }

  private say(lines: Words[], a: string, b = '') {
    // Insert values literally in one pass, even when a name resembles a placeholder.
    return tr(this.lang, this.bag.pick(lines, lines[0][0].length)).replace(/\{[ab]\}/g, (slot) =>
      slot === '{a}' ? a : b,
    )
  }

  // Shared ticker reactions and hero signatures can be emphatic on screen.
  // Only adjust authored copy here, never a rendered line containing names.
  private aside(tail: string) {
    return tail.replace(/[!！]+/g, tx(this.lang, '。', '.'))
  }

  kill(attacker: string, victim: string, medal: string, tail: string, mood: Mood, signature = false) {
    const action = this.say(actions, attacker, victim)
    const style = this.bag.pick(formats, 13)
    const solo = medal === tx(this.lang, '單殺', 'Solo kill', '单杀')
    // The solo reaction often says it already. Never drop a stacked award.
    if (solo && mood === 'playful' && tail && !signature && style !== 'short')
      return this.join(action, this.aside(tail))

    const labels = medal.split(/\s*[！!·。.]+\s*/u).filter(Boolean)
    const award = labels.length ? labels.join(tx(this.lang, '，', ', ')) + tx(this.lang, '。', '.') : ''
    const brief = style === 'short' || labels.length > 1
    const reaction = signature || !brief ? this.aside(tail) : ''
    if (style === 'medal' && award) return this.join(award, action, reaction)
    return this.join(action, award, reaction)
  }

  tower(actor: string, road: string, tail: string) {
    const fact = road
      ? this.say(tower, actor, road)
      : tx(this.lang, actor + '拆掉一座塔。', actor + ' takes a tower.', actor + '拆掉一座塔。')
    return this.join(fact, this.aside(tail))
  }

  objective(actor: string, boss: string, stolen: boolean, tail: string) {
    return this.join(this.say(stolen ? steal : secure, actor, boss), this.aside(tail))
  }

  lead(team: string, gold: number, comeback: boolean, tail: string) {
    return this.join(
      comeback ? tx(this.lang, '追上來了。', 'They’ve made up the deficit.', '追上来了。') : '',
      this.say(lead, team, String(gold)),
      this.aside(tail),
    )
  }

  win(team: string, tail: string) {
    return this.join(this.say(win, team), tail)
  }
}
