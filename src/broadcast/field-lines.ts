import { tx } from '../i18n.ts'
import type { Lang } from '../sim/types.ts'

// Keep each set of openings stable for Rotation. Fill in the live facts only
// after the play wins a slot, independently of the rotating punchline.
type Lines<Args extends unknown[]> = ((l: Lang, ...args: Args) => string)[]

export const cast: Lines<[who: string, skill: string]> = [
  (l, who, skill) =>
    tx(l, `${who}開大了，${skill}！`, `${who} goes for ${skill}!`, `${who}开大了，${skill}！`),
  (l, who, skill) =>
    tx(l, `來了！${who}，${skill}！`, `Here it comes! ${skill} from ${who}!`, `来了！${who}，${skill}！`),
  (l, who, skill) =>
    tx(l, `看${who}，${skill}出手！`, `Watch ${who}! There’s ${skill}!`, `看${who}，${skill}出手！`),
  (l, who, skill) => tx(l, `${who}使出${skill}！`, `${who} unleashes ${skill}!`, `${who}使出${skill}！`),
  (l, who, skill) =>
    tx(l, `${skill}！${who}開大啦！`, `${skill}! ${who} pops the ult!`, `${skill}！${who}开大啦！`),
  (l, who, skill) =>
    tx(l, `${who}現在就交${skill}？`, `Did ${who} just pop ${skill}?`, `${who}这就交${skill}了？`),
  (l, who, skill) =>
    tx(
      l,
      `${who}交了${skill}，看走位！`,
      `${who} casts ${skill}. Watch the footwork!`,
      `${who}交了${skill}，看走位！`,
    ),
  (l, who, skill) =>
    tx(
      l,
      `大招亮出來啦！${who}，${skill}！`,
      `Ult’s out! ${skill} from ${who}!`,
      `大招亮出来了！${who}，${skill}！`,
    ),
  (l, who, skill) =>
    tx(
      l,
      `${who}不藏了，直接開${skill}！`,
      `${who} goes big with ${skill}!`,
      `${who}不藏了，直接开${skill}！`,
    ),
  (l, who, skill) =>
    tx(l, `${who}開了${skill}，怎麼接？`, `${who} uses ${skill}. What now?`, `${who}开了${skill}，怎么接？`),
]

export const buy: Lines<[who: string, item: string]> = [
  (l, who, item) =>
    tx(l, `${who}把${item}做出來了。`, `${who} just picked up ${item}.`, `${who}把${item}做出来了。`),
  (l, who, item) =>
    tx(l, `喔，${who}買了${item}！`, `Oh, ${who} just bought ${item}!`, `哦，${who}买了${item}！`),
  (l, who, item) =>
    tx(l, `${item}到手，恭喜${who}！`, `That’s ${item} complete for ${who}!`, `${item}到手，恭喜${who}！`),
  (l, who, item) => tx(l, `${who}合出${item}了！`, `${who} finishes ${item}!`, `${who}合出${item}了！`),
  (l, who, item) =>
    tx(l, `${who}買什麼？${item}！`, `What did ${who} buy? ${item}!`, `${who}买了啥？${item}！`),
  (l, who, item) =>
    tx(
      l,
      `看裝備欄，${who}有${item}了。`,
      `Check the build. ${who} has ${item} now.`,
      `看装备栏，${who}有${item}了。`,
    ),
  (l, who, item) => tx(l, `${item}，${who}買單！`, `${item} goes on ${who}’s tab!`, `${item}，${who}买单！`),
  (l, who, item) =>
    tx(
      l,
      `${who}大裝到手！是${item}！`,
      `Big purchase for ${who}! It’s ${item}!`,
      `${who}大件到手！是${item}！`,
    ),
  (l, who, item) =>
    tx(
      l,
      `${who}出了${item}，記一下時間。`,
      `${who} buys ${item}. Note the timing.`,
      `${who}出了${item}，记下时间。`,
    ),
  (l, who, item) =>
    tx(
      l,
      `${item}做好了，${who}怎麼打？`,
      `${item} is in. How does ${who} play it?`,
      `${item}做出来了，${who}怎么打？`,
    ),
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
      `${who}回城讀條了，能讀完嗎？`,
      `${who} starts to recall. Can it finish?`,
      `${who}回城读条了，能读完吗？`,
    ),
  (l, who) => tx(l, `${who}按回城了！`, `${who} hits recall!`, `${who}按回城了！`),
  (l, who) =>
    tx(
      l,
      `${who}在回城。千萬別被打到！`,
      `${who} is recalling. Don’t get clipped!`,
      `${who}在回城。可别挨打！`,
    ),
  (l, who) => tx(l, `盯著${who}的回城條！`, `Watch that recall bar on ${who}!`, `盯住${who}的回城条！`),
  (l, who) =>
    tx(
      l,
      `${who}要回城了，誰能打斷？`,
      `${who} channels recall. Who can stop it?`,
      `${who}要回城了，谁能打断？`,
    ),
]

export const flash: Lines<[who: string]> = [
  (l, who) => tx(l, `${who}殘血交閃！`, `${who} flashes with so little health left!`, `${who}残血交闪！`),
  (l, who) => tx(l, `哇！${who}這個閃現！`, `Whoa, what a flash from ${who}!`, `哇！${who}这个闪现！`),
  (l, who) =>
    tx(l, `只剩這點血，${who}閃了！`, `Look at that health bar! ${who} flashes!`, `只剩这点血，${who}闪了！`),
  (l, who) => tx(l, `${who}交閃了，夠遠嗎？`, `${who} flashes! Far enough?`, `${who}交闪了，够远吗？`),
  (l, who) => tx(l, `${who}，閃現！`, `${who} pops Flash!`, `${who}，闪现！`),
  (l, who) =>
    tx(l, `${who}用掉閃現，記時間！`, `Flash down for ${who}. Start the clock!`, `${who}用掉闪现，记时间！`),
  (l, who) => tx(l, `看到沒？${who}閃現了！`, `Catch that flash from ${who}?`, `看见没？${who}闪现了！`),
]

export const heal: Lines<[who: string]> = [
  (l, who) => tx(l, `${who}開治療，夠嗎？`, `${who} pops a heal! Is it enough?`, `${who}开治疗，够吗？`),
  (l, who) =>
    tx(l, `哇，${who}這口治療！`, `Oh, the timing on that heal from ${who}!`, `哇，${who}这口治疗！`),
  (l, who) => tx(l, `${who}交治療了！`, `${who} uses a heal!`, `${who}交治疗了！`),
  (l, who) => tx(l, `治療來了，${who}出手！`, `Here comes the heal from ${who}!`, `治疗来了，${who}出手！`),
  (l, who) =>
    tx(
      l,
      `${who}按了治療，快看血條！`,
      `${who} pops the heal. Watch those bars!`,
      `${who}按了治疗，快看血条！`,
    ),
  (l, who) => tx(l, `${who}的治療交掉囉。`, `Heal’s down for ${who}.`, `${who}的治疗用掉了。`),
  (l, who) =>
    tx(l, `來得及嗎？${who}開治療了！`, `In time? ${who} casts a heal!`, `来得及吗？${who}开治疗了！`),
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
  (l, a, b, hp) =>
    tx(
      l,
      `${a}追著${b}！剩 ${hp}% 能跑掉嗎？`,
      `${a} chases ${b}! Is ${hp}% enough to escape?`,
      `${a}追着${b}！剩 ${hp}% 能跑掉吗？`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `${b}只剩 ${hp}%！${a}要追多遠？`,
      `${b} is at ${hp}%! How far will ${a} chase?`,
      `${b}只剩 ${hp}%！${a}要追多远？`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `${a}在追！${b}剩 ${hp}%，看走位！`,
      `${a} in pursuit! Watch ${b}’s footwork at ${hp}%!`,
      `${a}在追！${b}剩 ${hp}%，看走位！`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `${b}剩 ${hp}% 在跑，${a}在後面追！`,
      `${b} on the run at ${hp}%! ${a} follows!`,
      `${b}剩 ${hp}% 在跑，${a}在后面追！`,
    ),
  (l, a, b, hp) =>
    tx(l, `${a}追擊，${b}剩 ${hp}%。`, `${a} on the hunt. ${b} at ${hp}%.`, `${a}追击，${b}剩 ${hp}%。`),
  (l, a, b, hp) =>
    tx(
      l,
      `${b}剩 ${hp}%，甩得掉${a}嗎？`,
      `${b} has ${hp}% left. Can they shake ${a}?`,
      `${b}剩 ${hp}%，甩得掉${a}吗？`,
    ),
  (l, a, b, hp) =>
    tx(
      l,
      `${b}，別回頭！剩 ${hp}%，${a}在追啊！`,
      `Don’t look back, ${b}! ${hp}% left and ${a} chasing!`,
      `${b}，别回头！剩 ${hp}%，${a}在追啊！`,
    ),
]

export const duel: Lines<[a: string, b: string]> = [
  (l, a, b) => tx(l, `${a}跟${b}打得好兇！`, `${a} and ${b} are going toe to toe!`, `${a}跟${b}打得好凶！`),
  (l, a, b) => tx(l, `好！${a}這下打中了${b}！`, `Oh, ${a} lands a hit on ${b}!`, `好！${a}这下打中了${b}！`),
  (l, a, b) =>
    tx(l, `看這邊，${a}單挑${b}！`, `Watch this duel! ${a} against ${b}!`, `看这边，${a}单挑${b}！`),
  (l, a, b) => tx(l, `${a}對${b}，單挑！`, `${a} versus ${b}. One on one!`, `${a}对${b}，单挑！`),
  (l, a, b) =>
    tx(
      l,
      `${a}跟${b}換血，誰佔上風？`,
      `${a} and ${b} trade hits. Who’s ahead?`,
      `${a}和${b}换血，谁占上风？`,
    ),
  (l, a, b) => tx(l, `${a}一招，${b}一招！`, `${a} and ${b}, blow for blow!`, `${a}一招，${b}一招！`),
  (l, a, b) =>
    tx(l, `${a}和${b}交手，注意距離。`, `${a} duels ${b}. Watch the spacing.`, `${a}和${b}交手，注意距离。`),
  (l, a, b) =>
    tx(l, `${a}打到${b}！還要拚嗎？`, `${a} tags ${b}! Keep fighting?`, `${a}打到${b}！还要拼吗？`),
  (l, a, b) =>
    tx(
      l,
      `${a}跟${b}互打，誰來敲鐘？`,
      `${a} and ${b} are slugging it out! Where’s the bell?`,
      `${a}和${b}对打，谁来敲钟？`,
    ),
  (l, a, b) =>
    tx(
      l,
      `好快！${a}和${b}你來我往！`,
      `What a flurry of hits between ${a} and ${b}!`,
      `好快！${a}和${b}你来我往！`,
    ),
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
  (l, a, b, n) =>
    tx(
      l,
      `${a}打中${b}！這團有 ${n} 人！`,
      `${a} hits ${b}! ${n} in the fight!`,
      `${a}打中${b}！这波团有 ${n} 人！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `這團幾個人？${n} 個！${a}打到${b}！`,
      `How many in this fight? ${n}! ${a} tags ${b}!`,
      `这波团几个人？${n} 个！${a}打到${b}！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${n} 人交戰，先看${a}跟${b}的距離。`,
      `${n} in combat. Watch the gap between ${a} and ${b}.`,
      `${n} 人交战，先看${a}和${b}的距离。`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${a}這下打到誰？${b}！${n} 人混戰！`,
      `Who did ${a} hit? ${b}! It’s a ${n}-hero brawl!`,
      `${a}这下打到谁了？${b}！${n} 人混战！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${a}槓上${b}，場上 ${n} 人打成一團！`,
      `${a} takes on ${b} in a ${n}-hero scrap!`,
      `${a}对上${b}，场上 ${n} 人打成一团！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${n} 個人在打！鏡頭跟著${a}，打到${b}了！`,
      `${n} fighting! Stay on ${a}. There’s a hit on ${b}!`,
      `${n} 个人在打！镜头跟着${a}，打到${b}了！`,
    ),
  (l, a, b, n) =>
    tx(
      l,
      `${n} 人打成一團，${b}吃了${a}一下！`,
      `In that ${n}-hero fight, ${b} takes a hit from ${a}!`,
      `${n} 人打成一团，${b}挨了${a}一下！`,
    ),
]

export const clear: Lines<[who: string, camp: string]> = [
  (l, who, camp) => tx(l, `${who}收下${camp}。`, `${who} takes the ${camp}.`, `${who}收下${camp}。`),
  (l, who, camp) => tx(l, `${camp}，歸${who}了！`, `The ${camp} goes to ${who}!`, `${camp}，归${who}了！`),
  (l, who, camp) =>
    tx(l, `好，${who}拿到了${camp}！`, `There we go! ${who} bags the ${camp}!`, `好，${who}拿到了${camp}！`),
  (l, who, camp) =>
    tx(
      l,
      `${who}清掉${camp}，下一站呢？`,
      `${who} clears the ${camp}. Where next?`,
      `${who}清掉${camp}，下一站呢？`,
    ),
  (l, who, camp) =>
    tx(l, `誰拿到${camp}？${who}！`, `Who got the ${camp}? ${who}!`, `谁拿到${camp}？${who}！`),
  (l, who, camp) => tx(l, `${who}，${camp}入袋！`, `${who} pockets the ${camp}!`, `${who}，${camp}到手！`),
  (l, who, camp) =>
    tx(
      l,
      `${camp}被${who}收了。記一下時間。`,
      `The ${camp} falls to ${who}. Note the time.`,
      `${camp}被${who}收了。记下时间。`,
    ),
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
  (l, who, camp) =>
    tx(
      l,
      `${camp}，誰搶的？${who}！`,
      `Who gets the steal on the ${camp}? ${who}!`,
      `${camp}，谁抢的？${who}！`,
    ),
  (l, who, camp) =>
    tx(
      l,
      `${who}偷到${camp}了，快溜！`,
      `${who} steals the ${camp}. Now run!`,
      `${who}偷到${camp}了，快溜！`,
    ),
  (l, who, camp) =>
    tx(l, `${who}這也能搶到${camp}？`, `Did ${who} just steal the ${camp}?`, `${who}这也能抢到${camp}？`),
  (l, who, camp) =>
    tx(l, `${camp}被搶了！是${who}！`, `The ${camp} is stolen! It’s ${who}!`, `${camp}被抢了！是${who}！`),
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
      `Minions collide in ${lane}. Spend a spell to reset faster?`,
      `${lane}两边小兵碰头。留个技能清线，回城就快一点。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰上了。先看哪邊的前排撐得久。`,
      `Waves collide in ${lane}. Which front line holds longer?`,
      `${lane}小兵碰上了。先看哪边的前排撑得久。`,
    ),
  (l, lane) => tx(l, `${lane}兩波兵撞上啦！`, `The waves clash in ${lane}!`, `${lane}两波兵撞上了！`),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰頭，這波要控在哪裡？`,
      `Minions meet in ${lane}. Where would you hold this wave?`,
      `${lane}小兵碰头，这波线要控在哪儿？`,
    ),
  (l, lane) =>
    tx(
      l,
      `看${lane}，兵線交會了。先清兵還是先換血？`,
      `Waves meeting in ${lane}. Clear first or trade first?`,
      `看${lane}，兵线交汇了。先清兵还是先换血？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩邊的兵碰面了。誰能先把線推出去？`,
      `Both waves meet in ${lane}. Who can shove first?`,
      `${lane}两边的兵碰面了。谁能先把线推出去？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兵線撞在一起。推太深，小心有人繞背。`,
      `Waves collide in ${lane}. Push too far and risk a flank.`,
      `${lane}兵线撞在一起。推太深，小心有人绕后。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰頭啦！這波有沒有人要啊？`,
      `The minions meet in ${lane}. Any takers?`,
      `${lane}小兵碰头啦！这波兵有人要吗？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩波兵交會。看好小兵血量，別漏尾刀。`,
      `The waves meet in ${lane}. Watch those minion bars for last hits.`,
      `${lane}两波兵交汇。看好小兵血量，别漏刀。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩邊小兵碰上了。能把線留在塔前嗎？`,
      `Minions clash in ${lane}. Can you hold them outside tower range?`,
      `${lane}两边小兵碰上了。能把线控在塔前吗？`,
    ),
  (l, lane) =>
    tx(
      l,
      `注意${lane}這波兵，兩邊碰頭了。`,
      `Eyes on ${lane} as the two waves meet.`,
      `留意${lane}这波兵，两边碰头了。`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兵線碰頭，清完能去摸塔嗎？`,
      `Waves clash in ${lane}. Clear and chip the tower?`,
      `${lane}兵线碰头，清完能去磨塔吗？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}小兵碰面啦。要回城還是多吃這波？`,
      `Minions meet in ${lane}. Recall or stay for the wave?`,
      `${lane}小兵碰面了。回城还是多吃这波？`,
    ),
  (l, lane) =>
    tx(
      l,
      `${lane}兩波小兵碰面了。來，猜哪邊贏？`,
      `The minions square off in ${lane}. Which side wins?`,
      `${lane}两波小兵碰面了。来，猜哪边赢？`,
    ),
]
