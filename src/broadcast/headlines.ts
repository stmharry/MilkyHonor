import { tr, tx } from '../i18n.ts'
import type { Lang, Words } from '../sim/types.ts'
import { Rotation } from './rotation.ts'
import type { Mood } from './types.ts'

// Each sentence has its own word order in each language.
const actions: Words[] = [
  ['{a}收掉{b}！', '{a} drops {b}!', '{a}收掉了{b}！'],
  ['{a}把{b}送回泉水！', '{a} sends {b} packing!', '{a}把{b}送回泉水！'],
  ['{a}這一下，帶走{b}！', '{a} clips {b} for the finish!', '{a}这一下，带走{b}！'],
  ['{b}沒撐住，{a}拿下！', 'Down goes {b}! Credit to {a}.', '{b}没扛住，{a}拿下！'],
  ['{a}灌翻了{b}！', '{a} folds {b}!', '{a}掀翻了{b}！'],
  ['{a}出手，{b}倒地！', '{a} strikes and {b} goes down!', '{a}出手，{b}倒地！'],
  ['這一分給{a}，{b}得等復活！', 'One for {a}. {b} gets the respawn timer!', '这一分归{a}，{b}得等复活！'],
  ['{a}抓到了！{b}回家！', '{a} catches {b} and closes it out!', '{a}抓到了！{b}回家！'],
  ['{b}倒了！最後一下是{a}！', 'Last hit from {a}! That’s it for {b}.', '{b}倒了！最后一下是{a}！'],
  ['{a}一招收尾，{b}出局！', '{a} deletes {b}!', '{a}一招收尾，{b}出局！'],
  ['{a}擊倒{b}，賞金入袋！', '{a} takes the bounty on {b}!', '{a}击倒{b}，赏金到手！'],
  ['{a}贏下這波，{b}先休息！', '{a} outplays {b}!', '{a}拿下这波，{b}先歇一歇！'],
  ['等一下——是{a}收了{b}！', 'Wait for it — {a} gets {b}!', '等一下——是{a}拿下了{b}！'],
  ['誰能攔住{a}？{b}沒攔住！', 'Can anyone stop {a}? {b} couldn’t!', '谁能拦住{a}？{b}没拦住！'],
  ['{a}，漂亮！{b}出局。', 'Beautiful from {a}! {b} is out.', '{a}，漂亮！{b}出局。'],
  ['這一回合，{a}送走{b}。', 'That round goes to {a} over {b}.', '这一回合，{a}送走{b}。'],
  ['再看一眼！{b}倒在{a}手上！', 'Take another look! {b} falls to {a}!', '再看一眼！{b}倒在{a}手上！'],
  ['{b}還有機會嗎？{a}說沒有。', 'A chance for {b}? {a} says no.', '{b}还有机会吗？{a}说没有。'],
  ['收尾的是誰？{a}帶走{b}！', 'Who finishes it? {a} takes out {b}!', '谁来收尾？{a}带走{b}！'],
  ['{a}點名，{b}讀秒！', '{a} puts {b} on the clock!', '{a}点名，{b}读秒！'],
]
const interjections: Words[] = [
  ['哇！', 'Whoa!', '哇！'],
  ['漂亮！', 'Clean!', '漂亮！'],
  ['天啊！', 'No way!', '天哪！'],
  ['看這波！', 'Watch this!', '看这波！'],
  ['離譜！', 'Unreal!', '离谱！'],
  ['有夠狠！', 'Boom!', '够狠的！'],
  ['喔唷！', 'Oh, spicy!', '哎哟！'],
  ['好球！', 'What a play!', '好家伙！'],
  ['誰看到了？', 'Did you see that?', '谁看见了？'],
  ['欸，注意看！', 'Eyes on this!', '诶，注意看！'],
]
const tower: Words[] = [
  ['{a}拆掉了{b}塔！', '{a} knocks down the {b} tower!', '{a}拆掉了{b}塔！'],
  ['{b}塔倒了，{a}再開一路！', 'The {b} tower falls to {a}!', '{b}塔倒了，{a}打开了缺口！'],
  ['{a}推進，{b}塔沒了！', '{a} pushes through on {b}. Tower down!', '{a}推进，{b}塔没了！'],
  ['看{b}！{a}把塔拆了！', 'Over on {b}, {a} takes a tower!', '看{b}！{a}把塔拆了！'],
]
const steal: Words[] = [
  ['{a}搶到{b}了！', '{a} steals the {b}!', '{a}抢到了{b}！'],
  ['誰搶到{b}？是{a}！', 'Who got the {b}? {a} stole it!', '谁抢到{b}？是{a}！'],
  ['{b}被{a}搶走了！', 'The {b}, snatched away by {a}!', '{b}被{a}抢走了！'],
  ['壓線一擊！{a}搶下{b}！', 'Right at the wire! {a} swipes the {b}!', '极限一击！{a}抢下{b}！'],
]
const secure: Words[] = [
  ['{a}拿下{b}。', '{a} secures the {b}.', '{a}拿下{b}。'],
  ['{b}倒地，這隻歸{a}！', 'The {b} goes down. It belongs to {a}!', '{b}倒地，这只归{a}！'],
  ['收下來了！{a}打掉{b}！', 'That’s the {b} in the bag for {a}!', '收下了！{a}打掉{b}！'],
  ['河道傳來消息，{a}拿到{b}了。', 'From the river, a {b} for {a}.', '河道传来消息，{a}拿到了{b}。'],
]
const lead: Words[] = [
  ['{a}超前了，現在多出{b}金。', '{a} goes ahead by {b} gold.', '{a}反超了，现在多出{b}金币。'],
  ['看一下經濟，{a}領先{b}金。', 'Check the gold. {a} is up by {b}.', '看一眼经济，{a}领先{b}金币。'],
  ['帳本翻過來，{a}多了{b}金！', 'The lead changes hands. {a}, up {b} gold!', '账本翻过来，{a}多了{b}金币！'],
  ['{b}金的優勢，來到{a}手上！', 'A {b} gold lead, now in the hands of {a}!', '{b}金币的优势，来到{a}手里！'],
]
const win: Words[] = [
  ['{a}贏啦！', '{a} wins!', '{a}赢了！'],
  ['拿下比賽的是{a}！', 'The match goes to {a}!', '拿下比赛的是{a}！'],
  ['恭喜{a}，這局拿下了！', 'Give it up for {a}! That’s game!', '恭喜{a}，这局拿下了！'],
  ['結束了！{a}獲勝！', 'It’s over! Victory for {a}!', '结束了！{a}获胜！'],
]
const formats = ['direct', 'cheer', 'medal', 'punch', 'finish', 'react', 'staccato'] as const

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

  kill(attacker: string, victim: string, medal: string, tail: string, mood: Mood, signature = false) {
    const action = this.say(actions, attacker, victim)
    const style = this.bag.pick(formats, 13)
    const cheer = style === 'cheer' || (style === 'medal' && !medal)
    const opening = cheer ? tr(this.lang, this.bag.pick(interjections, 19)) : ''
    // Routine solo takedowns already have a one-on-one punchline. Give
    // that line room instead of saying "Solo kill" after every duel.
    if (mood === 'playful' && (style === 'direct' || style === 'cheer' || style === 'punch'))
      return this.join(opening, action, tail)
    const award = medal && medal + tx(this.lang, '！', '!')
    if (style === 'react') return this.join(tail, action, award)
    if (style === 'staccato' && !signature) return this.join(action, mood === 'playful' ? '' : award)
    // Let the biggest calls land without a joke between the action and medal.
    if (style === 'medal' && award) return this.join(award, action, tail)
    const joke = signature || !award || style === 'punch'
    return this.join(opening, action, award, joke ? tail : '')
  }

  tower(actor: string, road: string, tail: string) {
    const fact = road
      ? this.say(tower, actor, road)
      : tx(this.lang, actor + '拆掉一座塔！', actor + ' takes a tower!', actor + '拆掉一座塔！')
    return this.join(fact, tail)
  }

  objective(actor: string, boss: string, stolen: boolean, tail: string) {
    return this.join(this.say(stolen ? steal : secure, actor, boss), tail)
  }

  lead(team: string, gold: number, comeback: boolean, tail: string) {
    return this.join(
      comeback ? tx(this.lang, '逆轉了！', 'What a comeback!', '逆转了！') : '',
      this.say(lead, team, String(gold)),
      tail,
    )
  }

  win(team: string, tail: string) {
    return this.join(this.say(win, team), tail)
  }
}
