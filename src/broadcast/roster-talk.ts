import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, type Frame, type HeroId, type Words } from '../sim/types.ts'
import { family } from './banter.ts'
import { Rotation } from './rotation.ts'

// Keep the punch lines about this match's cast. Match longer hero names
// first, so Little Milky Frog never counts as a sighting of Milky Frog.
const names = [...HERO_IDS].sort((a, b) => heroes[b].name[0].length - heroes[a].name[0].length)
// Read each story once. Some of the "pick a Milkmate" lines need two
// specific heroes. Only offer those lines when both made it into the game.
const stories = family.map((line) => {
  let text = line[0]
  const cast = names.filter((id) => {
    const name = heroes[id].name[0]
    if (!text.includes(name)) return false
    text = text.replaceAll(name, '')
    return true
  })
  return { cast, line }
})
const profiles: Record<HeroId, Words> = {
  frog: [
    '奶蛙那隻托腮的手，等一下可是要拿來出拳的。',
    'Milky Frog rests that chin on a perfectly good punching hand.',
    '奶蛙那只托腮的手，等一下可是要用来出拳的。',
  ],
  powder: [
    '奶粉在看星星。被牽走的那位，記得揮揮手。',
    'Milky Powder is stargazing. Wave if you get hooked.',
    '奶粉在看星星。被牵走的那位，记得挥挥手。',
  ],
  bean: [
    '奶豆腿這麼短，怎麼跑到最後是攝影師在喘？',
    'Milky Bean has the shortest legs. Why is the cameraman out of breath?',
    '奶豆腿这么短，怎么跑到最后是摄像师在喘？',
  ],
  sigma: [
    '西格瑪奶蛙說再等一秒。這一秒要等多久？',
    'Sigma Frog wants one second. How long will that take?',
    '西格玛奶蛙说再等一秒。这一秒要等多久？',
  ],
  mai: [
    '奶麥睡著了。剛才那團棉花，牠說跟牠沒關係。',
    'Milky Mai is asleep. Apparently the toy came that way.',
    '奶麦睡着了。刚才那团棉花，它说跟它没关系。',
  ],
  dog: [
    '跟奶狗玩躲貓貓，誰准牠用鼻子的？',
    'Who let Milky Dog use that nose in hide-and-seek?',
    '跟奶狗玩捉迷藏，谁让它用鼻子了？',
  ],
  cat: [
    '奶貓的腳步很輕，耳機開再大聲也沒用。',
    'Turning up your headset won’t help you hear Milky Cat.',
    '奶猫的脚步很轻，耳机开再大声也没用。',
  ],
  mouse: [
    '奶鼠聽到金幣落地，連哪一枚滾遠了都知道。',
    'Milky Mouse can tell by ear which coin rolled away.',
    '奶鼠一听金币落地，就知道哪枚滚远了。',
  ],
  rabbit: [
    '奶兔練跨欄，教練把欄杆換成牆了。',
    'Milky Rabbit trains for hurdles. Coach had to put up walls.',
    '奶兔练跨栏，教练把栏杆换成墙了。',
  ],
  rooster: [
    '奶雞一開嗓，導播先把耳機拿遠一點。',
    'When Milky Rooster warms up, the crew takes off their headsets.',
    '奶鸡一开嗓，导播先把耳机拿远一点。',
  ],
  fish: [
    '奶魚剛才問我，河道有沒有速限？',
    'Milky Fish wants to know the speed limit in the river.',
    '奶鱼刚才问我，河道有没有限速？',
  ],
  soy: [
    '打成這樣，煉金術師豆奶的湯居然一滴都沒灑！',
    'Our alchemist Soy Milk fought through all that without spilling a drop of soup!',
    '打成这样，炼金术士豆奶的汤居然一滴都没洒！',
  ],
  tea: [
    '兩台攝影機追著奶茶跑，拍到的三個全是分身！',
    'Two cameras followed Milk Tea. We filmed three clones and missed the real one!',
    '两台摄像机追着奶茶跑，拍到的三个全是分身！',
  ],
  little: [
    '小奶蛙想學播報。我講一句，牠就講兩句。',
    'Little Milky Frog is learning to cast. One line from me, two back.',
    '小奶蛙想学播报。我说一句，它就说两句。',
  ],
  egg: [
    '奶蛋的安全守則只有一條，別敲。',
    'Milky Egg has one safety rule. No tapping.',
    '奶蛋的安全守则只有一条，别敲。',
  ],
  veil: [
    '奶皮子最怕被秒，最拿手的也是秒人。',
    'Milky Veil can drop you in a blink. It works both ways.',
    '奶皮子最怕被秒，最擅长的也是秒人。',
  ],
  bottle: [
    '奶瓶把脈之前，先叫主播深呼吸。',
    'Milky Bottle asked the caster to breathe before checking that pulse.',
    '奶瓶把脉之前，先叫主播深呼吸。',
  ],
  trickster: [
    '奶屎說草叢很安全。這句話你信幾成？',
    'Milky Poo says the brush is safe. What are the odds?',
    '奶屎说草丛很安全。这句话你信几成？',
  ],
}

const desk: Words[] = [
  [
    '導播叫我自然一點。好，我的手平常都放哪？',
    'The director said to act natural. What do I do with my hands?',
    '导播让我自然点。好，我平时手放哪儿来着？',
  ],
  [
    '手指放鬆一下。好，可以繼續緊張了。',
    'Relax those thumbs. All right, back to panicking.',
    '手指放松一下。好，可以继续紧张了。',
  ],
  [
    '猜猜誰會先回城？先看血條，再看誰膽子大。',
    'Who recalls first? Check their health. Then check their nerve.',
    '猜猜谁会先回城？先看血条，再看谁胆子大。',
  ],
  ['趁現在眨個眼，我們輪流盯。', 'Go ahead and blink. We’ll take turns.', '趁现在眨眨眼，咱们轮流盯着。'],
  [
    '剛才誰說最後一局？我們有錄音喔。',
    'Who said one last game? We have that on tape.',
    '刚才谁说最后一局？我们有录音哦。',
  ],
  [
    '有人按錯鍵，第一個動作是看旁邊有沒有人。',
    'After a misclick, always check who saw it.',
    '有人按错键，第一个动作是看旁边有没有人。',
  ],
  [
    '第一排的朋友，標語舉低一點，我也想看。',
    'Front row, lower those signs a little. I want to see too.',
    '前排的朋友，牌子举低点，我也想看。',
  ],
  [
    '耳機裡最可怕的三個字，相信我。',
    'Three scary words on comms. I’ve got this.',
    '耳机里最吓人的三个字，相信我。',
  ],
  [
    '兩邊都在等人先動，我連椅子都不敢轉。',
    'Both sides are waiting for a move. I’m scared to swivel my chair.',
    '双方都等着对面先动，我连椅子都不敢转。',
  ],
  [
    '鏡頭慢慢拉近，表情還是一模一樣。',
    'Zoom right in. Same expression as always.',
    '镜头慢慢拉近，表情还是一模一样。',
  ],
  [
    '有沒有發現，最安靜的時候大家都坐得特別直？',
    'Ever notice how everyone sits up when it gets quiet?',
    '有没有发现，最安静的时候大家都坐得特别直？',
  ],
  [
    '下一個精彩畫面，記得幫我留個位子。',
    'Save me a seat for the next highlight.',
    '下一个精彩画面，记得帮我留个位子。',
  ],
  [
    '看到隊友發集合，先確認一下他在哪裡。',
    'When a teammate calls for help, check where they are.',
    '看到队友发集合，先确认一下他在哪里。',
  ],
  [
    '兵線到塔前再跟上，塔的脾氣可不好。',
    'Let the wave go first. Towers have a temper.',
    '兵线到塔前再跟上，塔的脾气可不好。',
  ],
  [
    '把鏡頭往旁邊挪一點，先看看草裡有沒有動靜。',
    'Pan over a little. Any movement by the brush?',
    '把镜头往旁边挪一点，先看看草里有没有动静。',
  ],
  [
    '殘血回家要挑地方，路中間風有點大。',
    'Pick a safe spot to recall. Mid lane gets drafty.',
    '残血回家要挑地方，路中间风有点大。',
  ],
  [
    '線上就能出裝，不用特地回城喔。',
    'You can gear up in lane. Save the recall.',
    '线上就能出装备，不用特意回城啊。',
  ],
  ['想衝之前看一眼，閃現帶了嗎？', 'Before you dive, did you bring Flash?', '想冲之前看一眼，闪现带了吗？'],
  [
    '大件還差一點？先合個小件撐過這波。',
    'Still short of a full item? A component might get you through this fight.',
    '还差点才能出大件？先合个小件撑过这波。',
  ],
  [
    '有些招式要留到最後，尤其是保命的那招。',
    'Keep an escape ready for the way out.',
    '有些招式要留到最后，尤其是保命的那招。',
  ],
  [
    '先看小兵走到哪了，別讓它們自己去推塔。',
    'Where’s the wave? Those minions could use an escort.',
    '先看小兵走到哪了，别让它们自己去推塔。',
  ],
  [
    '注意草叢邊緣，視野一斷就不好追了。',
    'Watch the edge of the brush. Lose sight and the chase gets tricky.',
    '注意草丛边缘，视野一断就不好追了。',
  ],
  [
    '戰績表看完了，抬頭看一下戰場。',
    'Finished reading the scoreboard? Eyes back on the field.',
    '战绩表看完了，抬头看一下战场。',
  ],
  [
    '滑一下小地圖，就知道兵線離家還有多遠。',
    'Drag the minimap to see how far the wave has to go.',
    '滑一下小地图，就知道兵线离家还有多远。',
  ],
]

export class RosterTalk {
  private key = ''
  private choices: Words[] = []
  private nextHero = 0
  private turns = 0
  private neutral = [...desk, ...stories.filter((s) => !s.cast.length).map((s) => s.line)]
  private neutralLeft = this.neutral.length
  private rotation: Rotation
  constructor(seed: number) {
    this.rotation = new Rotation(seed)
  }
  line(f: Frame) {
    const active = new Set(
      f.roster.map((u) => u.hero).filter((id): id is HeroId => !!id && Object.hasOwn(profiles, id)),
    )
    const key = [...active].sort().join(',')
    if (key !== this.key) {
      this.key = key
      this.choices = [...active]
        .map((id) => profiles[id])
        .concat(
          stories.filter((s) => s.cast.length && s.cast.every((id) => active.has(id))).map((s) => s.line),
        )
      this.nextHero = this.choices.length
    }
    // Scatter the entire current cast through the first pass before repeating
    // a quip. A two-hero duel also draws on the neutral desk for long pauses.
    if (!this.nextHero && !this.neutralLeft) {
      this.nextHero = this.choices.length
      this.neutralLeft = this.neutral.length
    }
    if (this.nextHero && (!this.neutralLeft || this.turns++ % 3 !== 2)) {
      this.nextHero--
      return this.rotation.pick(this.choices, 1131)
    }
    this.neutralLeft--
    return this.rotation.pick(this.neutral, 59)
  }
}
