import { heroes } from '../sim/heroes.ts'
import { HERO_IDS, type Frame, type HeroId, type Words } from '../sim/types.ts'
import { family } from './banter.ts'
import { Rotation } from './rotation.ts'

// Keep the punch lines about this match's cast. Match longer hero names
// first, so Little Milky Frog never counts as a sighting of Milky Frog.
const names = [...HERO_IDS].sort((a, b) => heroes[b].name[0].length - heroes[a].name[0].length)
const owner = (line: Words) => names.find((id) => line[0].includes(heroes[id].name[0]))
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
    '奶豆挑鞋只問一件事，鞋底耐不耐磨？',
    'Milky Bean only asks how long the soles will last.',
    '奶豆挑鞋只问一件事，鞋底耐不耐磨？',
  ],
  sigma: [
    '西格瑪奶蛙說再等一秒。這一秒要等多久？',
    'Sigma Frog wants one second. How long will that take?',
    '西格玛奶蛙说再等一秒。这一秒要等多久？',
  ],
  dog: [
    '奶狗出門送件。簽收的時候，記得站穩。',
    'Milky Dog delivers. Plant your feet before you sign.',
    '奶狗出门送件。签收的时候，记得站稳。',
  ],
  cat: [
    '奶貓的腳步很輕，耳機開再大聲也沒用。',
    'Turning up your headset won’t help you hear Milky Cat.',
    '奶猫的脚步很轻，耳机开再大声也没用。',
  ],
  mouse: [
    '奶鼠點餐先問，集點能不能再集點？',
    'Milky Mouse wants loyalty points on the loyalty points.',
    '奶鼠点餐先问，积分能不能再积分？',
  ],
  rabbit: [
    '奶兔的送貨紀錄上，連牆壁都簽過名。',
    'Even the walls have signed for Milky Rabbit’s deliveries.',
    '奶兔的送货记录上，连墙壁都签过名。',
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
    '豆奶說這鍋湯不用扶。那可以扶一下主播嗎？',
    'Soy Milk’s pot is steady. Could someone hold the caster up?',
    '豆奶说这锅汤不用扶。那能扶一下主播吗？',
  ],
  tea: [
    '奶茶點了兩杯。店員數了一下，怎麼來了三位？',
    'Milk Tea ordered two drinks. Why are there three customers?',
    '奶茶点了两杯。店员数了一下，怎么来了三位？',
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
    '奶皮子從草裡探頭，隔壁那條路也看得見。',
    'Milky Veil peeks out of the brush and waves to the next lane.',
    '奶皮子从草里探头，隔壁那条路也看得见。',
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
    '主播桌上少了一根吸管。先別看我。',
    'A straw has disappeared from the desk. Don’t look at me.',
    '主播桌上少了一根吸管。先别看我。',
  ],
  [
    '手指放鬆一下。好，可以繼續緊張了。',
    'Relax those thumbs. All right, back to panicking.',
    '手指放松一下。好，可以继续紧张了。',
  ],
  [
    '你猜下一個回家的，會不會是想買鞋的？',
    'Will the next hero home be shopping for boots?',
    '你猜下一个回家的，会不会是想买鞋的？',
  ],
  ['趁現在喝口水，我幫你盯著。', 'Grab a sip of water. I’ll keep watch.', '趁现在喝口水，我帮你盯着。'],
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
    '坐第一排的朋友，爆米花可以往後傳嗎？',
    'Front row, could you pass the popcorn back?',
    '坐第一排的朋友，爆米花能往后传吗？',
  ],
  [
    '這時候最怕耳機裡傳來一句，相信我。',
    'Three dangerous words in your headset. Trust me, please.',
    '这时候最怕耳机里传来一句，相信我。',
  ],
  [
    '大家都在等機會，我在等那杯微糖。',
    'They’re waiting for an opening. I’m waiting for my drink.',
    '大家都在等机会，我在等那杯微糖。',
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
    '買裝備不用回家，這間店送得特別快。',
    'Shop on the move. Delivery here is instant.',
    '买装备不用回家，这家店送得特别快。',
  ],
  ['想衝之前看一眼，閃現帶了嗎？', 'Before you dive, did you bring Flash?', '想冲之前看一眼，闪现带了吗？'],
  [
    '想省點錢，從小件往上合就好。',
    'You can build the big items one component at a time.',
    '想省点钱，从小件往上合就好。',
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
  private neutral = [...desk, ...family.filter((w) => !owner(w))]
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
          family.filter((w) => {
            const h = owner(w)
            return h && active.has(h)
          }),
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
