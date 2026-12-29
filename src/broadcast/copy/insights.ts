import { tr, tx } from '../../i18n.ts'
import { augments, ranks, type Augment } from '../../sim/augments.ts'
import { items } from '../../sim/items/catalog.ts'
import type { Lang, Words } from '../../sim/types.ts'
import type { BoothStyle, Mood } from '../types.ts'

export type Metric = 'lastHits' | 'damage' | 'earned'
export type Insight =
  | { topic: 'bounty'; bounty: number }
  | { topic: 'augment'; card: Augment; stacks?: number }
  | { topic: 'hats'; hats: number }
  | { topic: 'gear' | 'wounds'; item: string }
  | { topic: 'save'; effect: 'item-shell' | 'item-preserve' | 'item-stasis' }
  | { topic: 'pressure'; count: number; lane: string }
  | { topic: 'quiet'; boss: string; seconds: number }
  | { topic: 'quiet'; metric: Metric; value: number; gap: number }

const labels: Record<Metric, Words> = {
  lastHits: ['尾刀', 'last hits', '补刀'],
  damage: ['對英雄傷害', 'hero damage', '对英雄伤害'],
  earned: ['累計收入', 'gold earned', '累计收入'],
}

// Short enough to call during a fight, even in the analyst booth.
const pickLines: Partial<Record<Augment, Words>> = {
  tapDancer: [
    '普攻加移速，跑得越快，出手越快。',
    'Attacks speed up those feet. Faster feet mean faster hands.',
    '普攻加移速，跑得越快，出手越快。',
  ],
  symphony: [
    '疊滿十二層，普攻多打一米，還能吸血。',
    'At twelve stacks, attacks reach a meter farther and omnivamp kicks in.',
    '叠满十二层，普攻多打一米，还能吸血。',
  ],
  curse: [
    '擊殺或助攻，一次收三層詛咒。',
    'Three curse stacks for a kill. Assists pay just as well.',
    '击杀或助攻，一次收三层诅咒。',
  ],
  conduit: [
    '每燒一下，一、二技能就少等一點。',
    'Each burn tick trims both basic skill cooldowns.',
    '每烧一下，一、二技能就少等一点。',
  ],
  goliath: [
    '體型大了 45%，最大生命多了 38%。',
    '45% bigger, with 38% more max health.',
    '体型大了 45%，最大生命多了 38%。',
  ],
  overclock: [
    '先加 40 點技能急速，一、二技能再各少等一秒。',
    '40 Skill Haste, then another second off the first two skills.',
    '先加 40 点技能急速，一、二技能再各少等一秒。',
  ],
  mysticPunch: [
    '普攻打中，三招都少等 1.25 秒。大招也算。',
    'Land a basic attack and all three skills get 1.25 seconds back. Even the ult.',
    '普攻打中，三招都少等 1.25 秒。大招也算。',
  ],
  eureka: [
    '法強每湊滿 4 點，就送 1 點技能急速。',
    'Every 4 points of ability power come with 1 point of Skill Haste.',
    '法强每凑满 4 点，就送 1 点技能急速。',
  ],
  windup: [
    '技能每打中敵方英雄一次，永久多 2 點技能急速。',
    'Each skill hit on an enemy hero earns 2 Skill Haste. For keeps.',
    '技能每打中敌方英雄一次，永久多 2 点技能急速。',
  ],
  axiomSurge: [
    '大招獨享 60 點急速，擊殺或助攻再退 10 秒。',
    '60 haste for the ult alone. Kills and assists knock another 10 seconds off.',
    '大招独享 60 点急速，击杀或助攻再退 10 秒。',
  ],
  gauntlet: [
    '技能也能暴擊，打出 155% 傷害。',
    'Skills can now crit for 155% damage.',
    '技能也能暴击，打出 155% 伤害。',
  ],
  glassCannon: [
    '拿 28% 最大生命，換 32% 傷害。',
    'Trading 28% of max health for 32% more damage.',
    '拿 28% 最大生命，换 32% 伤害。',
  ],
  drawSword: [
    '普攻距離變成 2.4 米，換來三成物攻。',
    'Attack range goes to 2.4 meters for 30% more attack damage.',
    '普攻距离变成 2.4 米，换来三成物攻。',
  ],
  dashing: [
    '每次放招，都能加速一秒半。',
    'Every cast buys a second and a half of extra speed.',
    '每次放招，都能加速一秒半。',
  ],
}

const bridgeWidth: Words = ['橋沒有跟著變寬。', 'The bridge is still the same width.', '桥没有跟着变宽。']
const dryPicks: Partial<Record<Augment, Words>> = {
  glassCannon: ['傷害加了，保險沒買。', 'Extra damage. No warranty.', '伤害加了，保险没买。'],
  drawSword: ['現在得當面打招呼了。', 'Introductions are now in person.', '现在得当面打招呼了。'],
  colossus: bridgeWidth,
  goliath: bridgeWidth,
  micro: ['鏡頭沒有拉遠。', 'The camera didn’t zoom out.', '镜头没有拉远。'],
  hatter: ['助攻也算帽子了。', 'Assists now come with hats.', '助攻也算帽子了。'],
  overclock: [
    '一、二技能各省一秒。轉播照原速。',
    'A second off the first two skills. We’re still broadcasting at normal speed.',
    '一、二技能各省一秒。转播照原速。',
  ],
  mysticPunch: [
    '一拳打掉 1.25 秒。這次受傷的是時鐘。',
    'One punch, 1.25 seconds gone. The clock took that one.',
    '一拳打掉 1.25 秒。这次受伤的是时钟。',
  ],
  eureka: [
    '每 4 點法強送 1 點技能急速。零頭先存著。',
    '1 Skill Haste per 4 ability power. Keep the change.',
    '每 4 点法强送 1 点技能急速。零头先存着。',
  ],
  windup: [
    '技能打中敵方英雄就上發條。對面負責出力。',
    'Skill hits wind the spring. Enemy heroes supply the labor.',
    '技能打中敌方英雄就上发条。对面负责出力。',
  ],
  axiomSurge: [
    '助攻也能讓大招少等 10 秒。客氣有回報。',
    'Even an assist takes 10 seconds off the ult. Sharing pays.',
    '助攻也能让大招少等 10 秒。客气有回报。',
  ],
}

function stackBonus(l: Lang, card: Augment, n: number, dry: boolean) {
  switch (card) {
    case 'windup':
      return tx(
        l,
        `這根發條就加了 ${2 * n} 點技能急速。`,
        `That spring alone adds ${2 * n} Skill Haste.`,
        `这根发条就加了 ${2 * n} 点技能急速。`,
      )
    case 'symphony':
      return dry
        ? tx(l, '站遠一米再聽。', 'Enjoy the concert from a meter farther back.', '站远一米再听。')
        : tx(
            l,
            '射程多一米，全能吸血加 12%。',
            'One extra meter of reach and 12% omnivamp.',
            '射程多一米，全能吸血加 12%。',
          )
    case 'deft':
      return tx(l, '疊滿了，攻速多六成。', 'Maxed out. That’s 60% more attack speed.', '叠满了，攻速多六成。')
    case 'evil':
      return tx(
        l,
        `光這張就多了 ${3 * n} 法強。`,
        `That card alone adds ${3 * n} ability power.`,
        `光这张就多了 ${3 * n} 法强。`,
      )
    case 'tankEngine':
    case 'vitality': {
      if (card === 'tankEngine' && dry && n >= 20)
        return tx(
          l,
          '個子不長了，血量還在長。',
          'Done growing taller. Still growing healthier.',
          '个子不长了，血量还在长。',
        )
      const hp = (card === 'tankEngine' ? 45 : 90) * n
      return tx(l, `多了 ${hp} 最大生命。`, `That’s ${hp} extra max health.`, `多了 ${hp} 最大生命。`)
    }
    case 'mindMatter':
      return tx(
        l,
        `光疊層就多了 ${15 * n} 法力。`,
        `The stacks alone add ${15 * n} mana.`,
        `光叠层就多了 ${15 * n} 法力。`,
      )
    case 'scoped':
      return tx(l, `多了 ${4 * n} 物攻。`, `That’s ${4 * n} extra attack damage.`, `多了 ${4 * n} 物攻。`)
    case 'siphon':
      return tx(
        l,
        `暴擊傷害多了 ${2 * n}%。`,
        `That’s ${2 * n}% more crit damage.`,
        `暴击伤害多了 ${2 * n}%。`,
      )
    case 'slap':
    case 'siege':
      return tx(
        l,
        `多了 ${12 * n} 適性之力。`,
        `That’s ${12 * n} extra adaptive force.`,
        `多了 ${12 * n} 适应之力。`,
      )
    case 'curse':
      return tx(
        l,
        `除了雙攻，還多了 ${18 * n} 最大生命。`,
        `That’s ${18 * n} extra max health on top of the damage boosts.`,
        `除了双攻，还多了 ${18 * n} 最大生命。`,
      )
    case 'duality':
      return tx(
        l,
        '普攻疊法強，放招疊物攻。',
        'Attacks stack ability power. Casts stack attack damage.',
        '普攻叠法强，放招叠物攻。',
      )
    case 'tapDancer':
      return tx(
        l,
        `移速多了 ${12 * n} 點，攻速也跟著漲。`,
        `That’s ${12 * n} extra move speed, and faster attacks too.`,
        `移速多了 ${12 * n} 点，攻速也跟着涨。`,
      )
    case 'conduit':
      return tx(
        l,
        '每燒一下，一、二技能少等 0.12 秒。',
        'Each burn tick cuts both basic cooldowns by 0.12 seconds.',
        '每烧一下，一、二技能少等 0.12 秒。',
      )
    default:
      return ''
  }
}

const perks: Partial<Record<Augment, Words>> = {
  colossus: [
    '體型大了 35%，生命多了 32%。',
    '35% bigger, with 32% more health.',
    '体型大了 35%，生命多了 32%。',
  ],
  micro: ['小了 25%，移速多了 20%。', '25% smaller, with 20% more move speed.', '小了 25%，移速多了 20%。'],
  hatter: [
    '帽子加成翻倍，擊殺或助攻再送一頂。',
    'Double hat bonuses and a hat for every kill or assist.',
    '帽子加成翻倍，击杀或助攻再送一顶。',
  ],
  blood: [
    '全能吸血加 25%，自然回血停了。',
    '25% more omnivamp, at the cost of passive health regen.',
    '全能吸血加 25%，自然回血停了。',
  ],
  reload: [
    '一、二技能有機會退回 70% 冷卻。',
    'The first two skills can refund 70% of their cooldowns.',
    '一、二技能有机会退回 70% 冷却。',
  ],
  phantom: [
    '每第三下普攻都有追擊。',
    'Every third basic attack gets a follow-up hit.',
    '每第三下普攻都有追击。',
  ],
  comet: [
    '技能打中英雄，能附加目標最大生命 10% 的魔法傷害。',
    'A skill hit can add 10% of the target hero’s max health as magic damage.',
    '技能打中英雄，能附加目标最大生命 10% 的魔法伤害。',
  ],
  refill: [
    '擊殺或助攻，技能剩餘冷卻減半。',
    'Kills and assists halve remaining skill cooldowns.',
    '击杀或助攻，技能剩余冷却减半。',
  ],
  bunker: ['雙防再加五成。', 'Armor and magic resist go up by half.', '双防再加五成。'],
}

export function describe(
  l: Lang,
  style: Exclude<BoothStyle, 'auto'>,
  alt: boolean,
  who: string,
  fact: Insight,
) {
  const dry = style === 'deadpan'
  const detail = style === 'analyst' || (style === 'balanced' && alt)
  const story = style === 'storyteller'
  const mood: Mood = dry ? 'dry' : detail ? 'analytic' : 'calm'
  const line = (title: string, body: string, extra = '') => ({
    title,
    body,
    mood,
    spoken: extra ? body + (l === 'en' ? ' ' : '') + extra : body,
  })
  switch (fact.topic) {
    case 'bounty': {
      const n = fact.bounty
      const title = tx(l, '終結賞金', 'Bounty', '终结赏金') + ' +' + n
      const body =
        story || alt
          ? tx(
              l,
              `誰能終結${who}的連殺？額外賞金 ${n}。`,
              `Who can end ${who}’s streak? There’s ${n} bonus gold on it.`,
              `谁能终结${who}的连杀？额外赏金 ${n}。`,
            )
          : tx(
              l,
              `終結${who}的連殺，能多拿 ${n} 金。`,
              `A shutdown on ${who} is worth ${n} extra gold.`,
              `终结${who}的连杀，能多拿 ${n} 金。`,
            )
      return line(
        title,
        body,
        dry
          ? tx(l, '還沒人領。', 'Still unclaimed.', '还没人领。')
          : detail && n === 200
            ? tx(l, '賞金已經封頂。', 'That’s the bounty cap.', '赏金已经封顶。')
            : '',
      )
    }
    case 'augment': {
      const card = augments[fact.card]
      const name = tr(l, card.name)
      if (fact.stacks !== undefined) {
        const n = fact.stacks
        return line(
          tx(l, '疊層', 'Stacks', '叠层'),
          story || alt
            ? tx(
                l,
                `看${who}的${name}，已經 ${n} 層了。`,
                `Look at ${who}. That’s ${n} stacks of ${name}.`,
                `看${who}的${name}，已经 ${n} 层了。`,
              )
            : tx(
                l,
                `${who}的${name}疊到 ${n} 層了。`,
                `${who} hits ${n} stacks of ${name}.`,
                `${who}的${name}叠到 ${n} 层了。`,
              ),
          stackBonus(l, fact.card, n, dry),
        )
      }
      const title = tr(l, ranks[card.rank])
      const body =
        story || alt
          ? tx(
              l,
              `${who}這一手選了${name}。`,
              `${who} takes ${name} from this hand.`,
              `${who}这一手选了${name}。`,
            )
          : tx(l, `${who}選了${name}。`, `${who} picks ${name}.`, `${who}选了${name}。`)
      const quip = dry && dryPicks[fact.card]
      if (quip) return line(title, body, tr(l, quip))
      if (detail && fact.card === 'colossus')
        return line(
          title,
          body,
          tx(
            l,
            '生命多了 32%，普攻還能附加自身最大生命 3% 的傷害。',
            '32% more health, and each attack adds 3% of max health as damage.',
            '生命多了 32%，普攻还能附加自身最大生命 3% 的伤害。',
          ),
        )
      if (detail && fact.card === 'micro')
        return line(
          title,
          body,
          tx(
            l,
            '移速多了 20%，還有 35 點技能急速。',
            '20% more move speed and 35 skill haste.',
            '移速多了 20%，还有 35 点技能急速。',
          ),
        )
      const perk = pickLines[fact.card] ?? (detail ? card.desc : (perks[fact.card] ?? card.desc))
      return line(title, body, tr(l, perk))
    }
    case 'hats': {
      const n = fact.hats
      const title = tx(l, '帽子計數', 'Hat count', '帽子计数')
      const body =
        story || alt
          ? tx(
              l,
              `再數一次，${who}已經有 ${n} 頂帽子。`,
              `Counting again, that’s ${n} hats for ${who}.`,
              `再数一次，${who}已经有 ${n} 顶帽子。`,
            )
          : tx(
              l,
              `${who}的帽子疊到 ${n} 頂了。`,
              `${who} is up to ${n} hats.`,
              `${who}的帽子叠到 ${n} 顶了。`,
            )
      return line(
        title,
        body,
        n >= 23
          ? tx(
              l,
              '畫面只看得到二十二頂，剩下的也算。',
              'Only 22 show up. The rest still count.',
              '画面只看得到二十二顶，剩下的也算。',
            )
          : dry
            ? tx(l, '頭還是一個。', 'Still just one head.', '头还是一个。')
            : detail
              ? tx(l, '一格裝備都不佔。', 'They take up no item slots.', '一格装备都不占。')
              : '',
      )
    }
    case 'gear':
    case 'wounds': {
      const gear = items[fact.item]
      const item = tr(l, gear.name)
      const body =
        alt || story
          ? tx(
              l,
              `${who}的裝備欄多了${item}。`,
              `${item} is now in ${who}’s build.`,
              `${who}的装备栏多了${item}。`,
            )
          : tx(l, `${who}合出${item}。`, `${who} finishes ${item}.`, `${who}合出${item}。`)
      if (fact.topic === 'wounds') {
        const trigger =
          fact.item === 'punish'
            ? tx(l, '直接命中', 'Direct hits')
            : tx(l, '技能傷害', 'Skill hits', '技能伤害')
        return line(
          tx(l, '限制回血', 'Anti-heal'),
          body,
          tx(
            l,
            `${trigger}讓目標少回四成血，持續 2.5 秒。`,
            `${trigger} cut healing by 40% for 2.5 seconds.`,
            `${trigger}让目标少回四成血，持续 2.5 秒。`,
          ),
        )
      }
      const { ad, ap, attackSpeed } = gear.bonus
      const speed = Math.round((attackSpeed ?? 0) * 100)
      const bonus = ad
        ? tx(l, `${ad} 物攻`, `${ad} attack damage`)
        : ap
          ? tx(l, `${ap} 法強`, `${ap} ability power`, `${ap} 法强`)
          : tx(l, `${speed}% 攻速`, `${speed}% attack speed`)
      return line(
        tx(l, '首件輸出裝', 'First offensive item', '首件输出装'),
        body,
        tx(
          l,
          `第一件輸出大裝，帶了 ${bonus}。`,
          `That first offensive item gives ${bonus}.`,
          `第一件输出大装，带了 ${bonus}。`,
        ),
      )
    }
    case 'save': {
      const title = tx(l, '保命裝', 'Item save', '保命装')
      if (fact.effect === 'item-preserve')
        return line(
          title,
          tx(
            l,
            `一秒保鮮名刀讓${who}保住最後 1 點血。`,
            `One-Second Preserver kept ${who} alive at 1 HP.`,
            `一秒保鲜名刀让${who}保住最后 1 点血。`,
          ),
          dry ? tx(l, '一點就夠了。', 'One was enough.', '一点就够了。') : '',
        )
      if (fact.effect === 'item-shell')
        return line(
          title,
          tx(
            l,
            `${who}靠復活殼回來了，帶著 35% 生命。`,
            `Eggshell brought ${who} back with 35% health.`,
            `${who}靠复活壳回来了，带着 35% 生命。`,
          ),
          dry
            ? tx(l, '這次不算陣亡。', 'No death on the scoreboard.', '这次不算阵亡。')
            : detail
              ? tx(
                  l,
                  '復活時有一秒半無敵。',
                  'That comes with a second and a half of invulnerability.',
                  '复活时有一秒半无敌。',
                )
              : '',
        )
      return line(
        title,
        tx(
          l,
          `${who}殘血開金身，爭取到一秒半。`,
          `Low on health, ${who} buys a second and a half in stasis.`,
          `${who}残血开金身，争取到一秒半。`,
        ),
        detail ? tx(l, '這段時間自己也不能動。', 'No actions until it ends.', '这段时间自己也不能动。') : '',
      )
    }
    case 'pressure': {
      const { lane, count } = fact
      const tower = lane ? lane + tx(l, '塔', ' tower') : tx(l, '防禦塔', 'tower', '防御塔')
      return line(
        tx(l, '兵線壓力', 'Lane pressure', '兵线压力'),
        tx(
          l,
          `${who}有 ${count} 隻小兵到${tower}前，十米內沒人守。`,
          `${who} has ${count} minions at the ${tower}. No defender within ten meters.`,
          `${who}有 ${count} 个小兵到${tower}前，十米内没人守。`,
        ),
      )
    }
    case 'quiet': {
      if ('boss' in fact) {
        const { boss, seconds } = fact
        return line(
          tx(l, '河道倒數', 'River timer', '河道倒数'),
          tx(
            l,
            `再過 ${seconds} 秒，${boss}就會出現。`,
            `${boss} will be up in ${seconds} seconds.`,
            `再过 ${seconds} 秒，${boss}就会出现。`,
          ),
        )
      }
      const { metric, value, gap } = fact
      const label = tr(l, labels[metric])
      return line(
        tx(l, '全場第一', 'Match leader', '全场第一'),
        detail || story
          ? tx(
              l,
              `${who}的${label}是 ${value}，比第二名多 ${gap}。`,
              `${who} leads with ${value} ${label}, ${gap} ahead of second place.`,
              `${who}的${label}是 ${value}，比第二名多 ${gap}。`,
            )
          : tx(
              l,
              `${who}的${label}達到 ${value}，暫居第一。`,
              `${who} leads the field with ${value} ${label}.`,
              `${who}的${label}达到 ${value}，暂居第一。`,
            ),
      )
    }
  }
}
