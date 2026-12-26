import { tx } from '../i18n.ts'
import type { Lang } from '../sim/types.ts'

// Keep each set of openings stable for Rotation. Fill in the live facts only
// after the play wins a slot, independently of the rotating punchline.
type Lines<Args extends unknown[]> = ((l: Lang, ...args: Args) => string)[]

export const cast: Lines<[who: string, skill: string]> = [
  (l, who, skill) =>
    tx(l, `${who}開大了，${skill}！`, `${who} goes for ${skill}!`, `${who}开大了，${skill}！`),
  (l, who, skill) =>
    tx(l, `來了！${who}的${skill}！`, `Here it comes! ${skill} from ${who}!`, `来了！${who}的${skill}！`),
  (l, who, skill) =>
    tx(l, `看${who}，${skill}出手！`, `Watch ${who}! There’s ${skill}!`, `看${who}，${skill}出手！`),
]

export const buy: Lines<[who: string, item: string]> = [
  (l, who, item) =>
    tx(l, `${who}把${item}做出來了。`, `${who} just picked up ${item}.`, `${who}把${item}做出来了。`),
  (l, who, item) =>
    tx(l, `喔，${who}買了${item}！`, `Oh, look what ${who} bought! ${item}!`, `哦，${who}买了${item}！`),
  (l, who, item) =>
    tx(l, `${item}到手，恭喜${who}！`, `That’s ${item} complete for ${who}!`, `${item}到手，恭喜${who}！`),
]

export const recall: Lines<[who: string]> = [
  (l, who) =>
    tx(
      l,
      `${who}這點血量敢回城？`,
      `${who} starts a recall on that little health?`,
      `${who}这点血量敢回城？`,
    ),
  (l, who) =>
    tx(l, `哎呀，${who}殘血開始回城！`, `Oh, a low-health recall from ${who}!`, `哎呀，${who}残血开始回城！`),
  (l, who) =>
    tx(
      l,
      `${who}想回城，這能讀完嗎？`,
      `${who} is so low! Can that recall finish?`,
      `${who}想回城，这能读完吗？`,
    ),
]

export const flash: Lines<[who: string]> = [
  (l, who) => tx(l, `${who}殘血交閃！`, `${who} flashes with so little health left!`, `${who}残血交闪！`),
  (l, who) => tx(l, `哇！${who}這個閃現！`, `Whoa, what a flash from ${who}!`, `哇！${who}这个闪现！`),
  (l, who) =>
    tx(l, `只剩這點血，${who}閃了！`, `Look at that health bar! ${who} flashes!`, `只剩这点血，${who}闪了！`),
]

export const heal: Lines<[who: string]> = [
  (l, who) => tx(l, `${who}趕緊補了一口！`, `${who} gets a heal off! Is it enough?`, `${who}赶紧补了一口！`),
  (l, who) =>
    tx(l, `哇，${who}這口治療！`, `Oh, the timing on that heal from ${who}!`, `哇，${who}这口治疗！`),
  (l, who) =>
    tx(
      l,
      `血量拉起來了，${who}開了治療！`,
      `Health back up! ${who} pops the heal!`,
      `血量拉起来了，${who}开了治疗！`,
    ),
]

export const chase: Lines<[hunter: string, runner: string, hp: number]> = [
  (l, a, b, hp) =>
    tx(
      l,
      `${a}追上來了，${b}只剩 ${hp}%！`,
      `${a} gives chase! ${b} is down to ${hp}%!`,
      `${a}追上来了，${b}只剩 ${hp}%！`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `${b}剩 ${hp}%，${a}還在追！`,
      `${b} at ${hp}%, with ${a} in pursuit!`,
      `${b}剩 ${hp}%，${a}还在追！`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `快跑！${b}剩 ${hp}%，身後就是${a}！`,
      `Run! ${b} has ${hp}% left and ${a} on the trail!`,
      `快跑！${b}剩 ${hp}%，身后就是${a}！`,
    ),
]

export const duel: Lines<[a: string, b: string]> = [
  (l, a, b) => tx(l, `${a}跟${b}打得好兇！`, `${a} and ${b} are going toe to toe!`, `${a}跟${b}打得好凶！`),
  (l, a, b) => tx(l, `好！${a}這下打中了${b}！`, `Oh, ${a} lands a hit on ${b}!`, `好！${a}这下打中了${b}！`),
  (l, a, b) =>
    tx(l, `看這邊，${a}單挑${b}！`, `Watch this duel! ${a} against ${b}!`, `看这边，${a}单挑${b}！`),
]

export const fight: Lines<[a: string, b: string, n: number]> = [
  (l, a, b, n) =>
    tx(
      l,
      `${a}打到${b}，${n} 個人捲進來了！`,
      `${a} catches ${b}! That’s ${n} in the fight!`,
      `${a}打到${b}，${n} 个人卷进来了！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `哇，${n} 人混戰！${a}打中了${b}！`,
      `Oh, ${n} in the thick of it! ${a} hits ${b}!`,
      `哇，${n} 人混战！${a}打中了${b}！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${n} 個人打起來了，看${a}對上${b}！`,
      `${n} heroes trading blows! Watch ${a} take on ${b}!`,
      `${n} 个人打起来了，看${a}对上${b}！`,
    ),
]

export const clear: Lines<[who: string, camp: string]> = [
  (l, who, camp) => tx(l, `${who}收下${camp}。`, `${who} takes the ${camp}.`, `${who}收下${camp}。`),
  (l, who, camp) => tx(l, `${camp}，歸${who}了！`, `The ${camp} goes to ${who}!`, `${camp}，归${who}了！`),
  (l, who, camp) =>
    tx(l, `好，${who}拿到了${camp}！`, `There we go! ${who} bags the ${camp}!`, `好，${who}拿到了${camp}！`),
]

export const steal: Lines<[who: string, camp: string]> = [
  (l, who, camp) => tx(l, `${who}把${camp}搶走啦！`, `${who} steals the ${camp}!`, `${who}把${camp}抢走啦！`),
  (l, who, camp) =>
    tx(
      l,
      `欸？${camp}被${who}偷走了！`,
      `Wait, the ${camp}? Stolen by ${who}!`,
      `哎？${camp}被${who}偷走了！`,
    ),
  (l, who, camp) =>
    tx(
      l,
      `好一手！${who}搶下${camp}！`,
      `What a steal! ${who} snatches the ${camp}!`,
      `好一手！${who}抢下${camp}！`,
    ),
]

export const meeting: Lines<[lane: string]> = [
  (l, lane) =>
    tx(
      l,
      `${lane}兵線碰頭了。先清完就有機會去支援。`,
      `The waves meet in ${lane}. A quick clear could buy time to roam.`,
      `${lane}兵线碰头了。先清完就有机会去支援。`,
    ),
  (l, lane) =>
    tx(
      l,
      `看看${lane}，兩邊小兵碰上了。這波誰來收？`,
      `Look at the waves meeting in ${lane}. Who picks up that gold?`,
      `看看${lane}，两边小兵碰上了。这波谁来收？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩波兵交會，想回城得算好時間。`,
      `Both waves are meeting in ${lane}. A recall now could cost a few last hits.`,
      `${lane}两波兵交会，想回城得算好时间。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰面了。慢慢補刀，還是一口氣推過去？`,
      `The minions meet in ${lane}. Play for last hits or push it out?`,
      `${lane}小兵碰面了。慢慢补刀，还是一口气推过去？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩邊小兵碰頭。留個技能清線，回城就快一點。`,
      `The waves meet in ${lane}. A spell on those minions could buy time to recall.`,
      `${lane}两边小兵碰头。留个技能清线，回城就快一点。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰上了。先看哪邊的前排撐得久。`,
      `The waves meet in ${lane}. Keep an eye on which front line holds longer.`,
      `${lane}小兵碰上了。先看哪边的前排撑得久。`,
    ),
]
