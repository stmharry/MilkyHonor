import { tr, tx } from '../../i18n.ts'
import { augments, ranks, type Augment } from '../../sim/augments.ts'
import { items } from '../../sim/items/catalog.ts'
import type { Lang, Words } from '../../sim/types.ts'
import type { BoothStyle, Mood } from '../types.ts'

export type Metric = 'lastHits' | 'damage' | 'earned'
export type Insight =
  | { topic: 'bounty'; bounty: number }
  | { topic: 'augment'; card: Augment }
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
      if (dry && fact.card === 'colossus')
        return line(
          title,
          body,
          tx(l, '橋沒有跟著變寬。', 'The bridge is still the same width.', '桥没有跟着变宽。'),
        )
      if (dry && fact.card === 'micro')
        return line(title, body, tx(l, '鏡頭沒有拉遠。', 'The camera didn’t zoom out.', '镜头没有拉远。'))
      if (dry && fact.card === 'hatter')
        return line(title, body, tx(l, '助攻也算帽子了。', 'Assists now come with hats.', '助攻也算帽子了。'))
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
      return line(title, body, tr(l, detail ? card.desc : (perks[fact.card] ?? card.desc)))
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
