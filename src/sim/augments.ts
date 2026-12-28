import { extraAugments } from './extra-augments.ts'
import type { ClassId, Unit, Words } from './types.ts'

export type Rarity = 'silver' | 'gold' | 'prismatic'
export const ranks = {
  silver: ['白銀', 'Silver', '白银'],
  gold: ['黃金', 'Gold', '黄金'],
  prismatic: ['稜彩', 'Prismatic', '棱彩'],
} as const satisfies Record<Rarity, Words>
export const stages = [
  { level: 3, rank: 'silver' },
  { level: 7, rank: 'gold' },
  { level: 11, rank: 'gold' },
  { level: 15, rank: 'prismatic' },
] as const
export const BOT_CHOICE_SECONDS = 1
export const REROLLS = 2
export const CAPPA_COST = 500
export const capName: Words = ['瘋帽奶昔', 'Cappa Milkshake', '疯帽奶昔']
export const capStats: Words = [
  '每頂永久加 8 物攻、12 法強、75 生命和 1.2% 移速。移速最多加 36%。不佔格。',
  'Each hat adds 8 AD, 12 AP, 75 HP and 1.2% speed. Speed caps at +36%. Uses no slot.',
  '每顶永久加 8 物攻、12 法强、75 生命和 1.2% 移速。移速最多加 36%。不占格。',
]

function card(rank: Rarity, likes: ClassId[], name: Words, desc: Words) {
  return { rank, likes, name, desc }
}
export const augments = {
  goose: card(
    'silver',
    ['support', 'mage'],
    ['黃金鵝', 'Golden Goose', '黄金鹅'],
    [
      '立得 500 蛙幣。自然收入與擊殺、助攻賞金 +45%。',
      'Gain 500 gold. Passive and takedown gold +45%.',
      '立得 500 蛙币。自然收入与击杀、助攻赏金 +45%。',
    ],
  ),
  thorn: card(
    'silver',
    ['fighter', 'tank'],
    ['反傷堡壘', 'Thorn Fortress', '反伤堡垒'],
    [
      '雙防 +45。反彈英雄直接傷害的 18%。',
      '+45 armor and MR. Reflect 18% of direct hero damage.',
      '双防 +45。反弹英雄直接伤害的 18%。',
    ],
  ),
  frost: card(
    'silver',
    ['tank', 'support'],
    ['冰霜新星', 'Frost Pulse', '冰霜新星'],
    [
      '受擊時令周圍敵人減速 40%，持續 2 秒。冷卻 8 秒。',
      'On hit taken, slow nearby foes by 40% for 2s. 8s cooldown.',
      '受击时令周围敌人减速 40%，持续 2 秒。冷却 8 秒。',
    ],
  ),
  fountain: card(
    'silver',
    ['mage', 'support'],
    ['法力湧泉', 'Mana Fountain', '法力涌泉'],
    [
      '法力 +400。每秒多回 5% 最大法力。',
      '+400 mana. Restore an extra 5% max mana per second.',
      '法力 +400。每秒多回 5% 最大法力。',
    ],
  ),
  shredder: card(
    'silver',
    ['assassin', 'marksman', 'mage'],
    ['破甲先鋒', 'Shredder', '破甲先锋'],
    [
      '物理穿透與法術穿透各 +30。',
      '+30 armor penetration and magic penetration.',
      '物理穿透与法术穿透各 +30。',
    ],
  ),
  drift: card(
    'silver',
    ['assassin', 'fighter'],
    ['移速鬼步', 'Drift King', '移速鬼步'],
    ['移速 +15%，韌性 +20%。', '+15% move speed and +20% tenacity.', '移速 +15%，韧性 +20%。'],
  ),
  cheer: card(
    'silver',
    ['support', 'tank'],
    ['團隊光環', 'Milky Cheer', '团队光环'],
    [
      '自己與附近隊友攻速 +15%，移速 +8%。不疊加。',
      'You and nearby allies gain 15% attack speed and 8% move speed. Does not stack.',
      '自己与附近队友攻速 +15%，移速 +8%。不叠加。',
    ],
  ),
  colossus: card(
    'gold',
    ['tank', 'fighter'],
    ['巨人奶蛙', 'Colossus Frog', '巨人奶蛙'],
    [
      '體型 +35%，生命 +32%。普攻附加自身最大生命 3% 的傷害。',
      '+35% size, +32% HP. Attacks add 3% of your max HP as damage.',
      '体型 +35%，生命 +32%。普攻附加自身最大生命 3% 的伤害。',
    ],
  ),
  micro: card(
    'gold',
    ['assassin', 'mage', 'support'],
    ['光速小不點', 'Micro Turbo', '光速小不点'],
    [
      '體型縮小 25%。移速 +20%，技能急速 +35。',
      'Shrink 25%. Gain 20% move speed and 35 skill haste.',
      '体型缩小 25%。移速 +20%，技能急速 +35。',
    ],
  ),
  bomber: card(
    'gold',
    ['assassin', 'mage'],
    ['自爆奶蛋', 'Dive Bomber', '自爆奶蛋'],
    [
      '擊殺敵方英雄時引爆，造成其最大生命 18% 的範圍真傷。',
      'Heroes you kill explode for 18% of their max HP as area true damage.',
      '击杀敌方英雄时引爆，造成其最大生命 18% 的范围真伤。',
    ],
  ),
  surge: card(
    'gold',
    ['assassin', 'marksman', 'mage'],
    ['暴擊過載', 'Crit Surge', '暴击过载'],
    [
      '暴擊率 +30%。技能可暴擊，造成 135% 傷害。',
      '+30% crit chance. Skills can crit for 135% damage.',
      '暴击率 +30%。技能可暴击，造成 135% 伤害。',
    ],
  ),
  overdrive: card(
    'gold',
    ['mage', 'assassin', 'support'],
    ['大招狂潮', 'Ult Overdrive', '大招狂潮'],
    [
      '大招急速 +50，大招傷害 +20%。',
      '+50 ultimate haste and +20% ultimate damage.',
      '大招急速 +50，大招伤害 +20%。',
    ],
  ),
  chain: card(
    'gold',
    ['marksman', 'fighter'],
    ['閃電鏈', 'Chain Spark', '闪电链'],
    [
      '普攻電擊附近 3 名敵人，造成 80 + 等級 × 8 傷害。冷卻 2 秒。',
      'Attacks zap 3 more foes for 80 + 8 per level. 2s cooldown.',
      '普攻电击附近 3 名敌人，造成 80 + 等级 × 8 伤害。冷却 2 秒。',
    ],
  ),
  barrier: card(
    'gold',
    ['marksman', 'fighter', 'mage'],
    ['吸血護盾', 'Overheal Shield', '吸血护盾'],
    [
      '溢出吸血轉為 5 秒護盾，最多 15% 最大生命。',
      'Excess vamp grants a 5s shield up to 15% of max HP.',
      '溢出吸血转为 5 秒护盾，最多 15% 最大生命。',
    ],
  ),
  last: card(
    'gold',
    ['tank', 'fighter', 'assassin'],
    ['極限殘血', 'Last Stand', '极限残血'],
    [
      '生命低於 35% 時，直接傷害 +30%。',
      'Deal 30% more direct damage below 35% HP.',
      '生命低于 35% 时，直接伤害 +30%。',
    ],
  ),
  tempo: card(
    'gold',
    ['marksman', 'fighter'],
    ['攻速狂人', 'Hyper Tempo', '攻速狂人'],
    ['攻速 +55%。不必先熱身。', '+55% attack speed. No warm-up required.', '攻速 +55%。不必先热身。'],
  ),
  hatter: card(
    'prismatic',
    ['tank', 'fighter', 'support'],
    ['瘋帽狂熱', 'Mad Hatter', '疯帽狂热'],
    [
      '帽子加成翻倍。每次擊殺或助攻送一頂帽子。',
      'Double hat bonuses. Gain a free hat on every kill or assist.',
      '帽子加成翻倍。每次击杀或助攻送一顶帽子。',
    ],
  ),
  blood: card(
    'prismatic',
    ['fighter', 'marksman', 'mage'],
    ['吸血鬼之夜', 'Blood Moon', '吸血鬼之夜'],
    [
      '全能吸血 +25%。停止自然回血。',
      '+25% omnivamp. Lose passive HP regeneration.',
      '全能吸血 +25%。停止自然回血。',
    ],
  ),
  reload: card(
    'prismatic',
    ['assassin', 'mage', 'support'],
    ['連射奶炮', 'Rapid Reload', '连射奶炮'],
    [
      '一、二技能有 30% 機率返還 70% 冷卻。',
      'Q and E have a 30% chance to refund 70% cooldown.',
      '一、二技能有 30% 概率返还 70% 冷却。',
    ],
  ),
  phantom: card(
    'prismatic',
    ['marksman', 'assassin', 'fighter'],
    ['雙重打擊', 'Phantom Hit', '双重打击'],
    [
      '每第三次普攻追加一次 75% 傷害的追擊。',
      'Every third attack strikes again for 75% of damage dealt.',
      '每第三次普攻追加一次 75% 伤害的追击。',
    ],
  ),
  comet: card(
    'prismatic',
    ['mage', 'support'],
    ['流星砸奶', 'Falling Star', '流星砸奶'],
    [
      '技能命中英雄附加 10% 目標最大生命的魔傷。冷卻 3 秒。',
      'Skill hits deal 10% of a hero’s max HP as extra magic damage. 3s cooldown.',
      '技能命中英雄附加 10% 目标最大生命的魔伤。冷却 3 秒。',
    ],
  ),
  refill: card(
    'prismatic',
    ['fighter', 'assassin', 'support'],
    ['自動續杯', 'Free Refills', '自动续杯'],
    [
      '擊殺或助攻回復 15% 生命，所有技能剩餘冷卻減半。',
      'Takedowns restore 15% HP and halve remaining skill cooldowns.',
      '击杀或助攻回复 15% 生命，所有技能剩余冷却减半。',
    ],
  ),
  bunker: card(
    'prismatic',
    ['tank', 'fighter'],
    ['鮮奶保險箱', 'Milk Vault', '鲜奶保险箱'],
    [
      '雙防 +50%。低於 35% 生命時獲得 25% 生命護盾。冷卻 24 秒。',
      '+50% defenses. Below 35% HP, gain a 25% HP shield. 24s cooldown.',
      '双防 +50%。低于 35% 生命时获得 25% 生命护盾。冷却 24 秒。',
    ],
  ),
  ...extraAugments,
}
export type Augment = keyof typeof augments
export const augmentIds = Object.keys(augments) as Augment[]
// A zero deadline keeps the hand open for a manual choice.
export type Offer = { level: number; choices: Augment[]; until: number; roll?: number }

export function pendingHands(u: Pick<Unit, 'level' | 'augments' | 'offer'>): number {
  if (!u.offer) return 0
  const chosen = u.augments?.length ?? 0
  let count = 1
  while (chosen + count < stages.length && u.level >= stages[chosen + count].level) count++
  return count
}

export const choiceDeadline = (now: number, bot: boolean) => (bot ? now + BOT_CHOICE_SECONDS : 0)

export const has = (u: Unit, id: Augment) => u.kind === 'hero' && !!u.augments?.includes(id)

export function stature(u: Pick<Unit, 'augments' | 'augmentStacks'>) {
  const cards = u.augments
  if (!cards?.length) return 1
  let scale = 1
  if (cards.includes('colossus')) scale += 0.35
  if (cards.includes('goliath')) scale += 0.45
  if (cards.includes('micro')) scale -= 0.25
  if (cards.includes('giantSlayer')) scale -= 0.15
  if (cards.includes('tankEngine')) scale += Math.min(20, u.augmentStacks?.tankEngine ?? 0) * 0.015
  return scale
}

const larger: readonly Augment[] = ['colossus', 'goliath']
const smaller: readonly Augment[] = ['micro', 'giantSlayer']
const conflicts: Partial<Record<Augment, readonly Augment[]>> = {
  colossus: smaller,
  goliath: smaller,
  micro: larger,
  giantSlayer: larger,
  surge: ['gauntlet'],
  gauntlet: ['surge'],
}

export function compatible(owned: readonly Augment[], id: Augment): boolean {
  return !owned.includes(id) && !conflicts[id]?.some((other) => owned.includes(other))
}

// Each seat has its own deck, independent of bot decisions and combat RNG.
export function deal(
  seed: number,
  seat: number,
  round: number,
  until = 0,
  owned: readonly Augment[] = [],
  roll = 0,
  melee = false,
): Offer {
  const stage = stages[round]
  const secondGold = stage.level === 11
  const level = secondGold ? 7 : stage.level
  let state = (seed ^ Math.imul(seat + 1, 0x9e3779b1) ^ Math.imul(level, 0x85ebca6b)) >>> 0
  const deck = augmentIds.filter((id) => augments[id].rank === stage.rank)
  for (let i = deck.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const j = Math.floor((state / 4294967296) * (i + 1))
    ;[deck[j], deck[i]] = [deck[i], deck[j]]
  }
  // Draw gold from opposite ends. Keep the initial level 11 hand compatible
  // with every possible pick from the initial level 7 hand.
  const avoid = secondGold ? [...owned, ...deck.slice(0, 3)] : owned
  if (secondGold) deck.reverse()
  const eligible = deck.filter((id) => !(melee && id === 'drawSword') && compatible(avoid, id))
  // Ownership stays fixed until a pick, so each revision can be reconstructed
  // without storing a history of private cards on the unit.
  const at = roll * 3
  return { level: stage.level, choices: eligible.slice(at, at + 3), until, roll }
}
