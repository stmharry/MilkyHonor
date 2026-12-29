import type { Rarity } from './augments.ts'
import type { ClassId, Words } from './types.ts'

function card(rank: Rarity, likes: ClassId[], name: Words, desc: Words) {
  return { rank, likes, name, desc }
}

export const extraAugments = {
  slap: card(
    'silver',
    ['tank', 'support', 'mage'],
    ['巴掌練功', 'Slap Around', '巴掌练功'],
    [
      '暈眩、定身或擊飛英雄，永久 +12 適性之力。每名英雄冷卻 3 秒。',
      'Stun, root or knock up a hero for +12 permanent Adaptive Force. 3s per target.',
      '眩晕、定身或击飞英雄，永久 +12 自适应之力。每名英雄冷却 3 秒。',
    ],
  ),
  deft: card(
    'silver',
    ['marksman', 'fighter'],
    ['手快有賞', 'Deft Hands', '手快有赏'],
    [
      '普攻英雄加 6% 攻速，持續 5 秒，最多 10 層。',
      'Attacking a hero grants +6% attack speed for 5s. Stacks up to 10 times.',
      '普攻英雄加 6% 攻速，持续 5 秒，最多 10 层。',
    ],
  ),
  tankEngine: card(
    'silver',
    ['tank', 'fighter'],
    ['重裝引擎', 'Tank Engine', '重装引擎'],
    [
      '與英雄交戰每滿 12 秒或擊殺、助攻，永久 +45 生命、+1.5% 體型。體型最多 +30%。',
      'Every 12s in hero combat or on takedown, permanently gain 45 HP and 1.5% size (max +30% size).',
      '与英雄交战每满 12 秒或击杀、助攻，永久 +45 生命、+1.5% 体型。体型最多 +30%。',
    ],
  ),
  mindMatter: card(
    'silver',
    ['mage', 'support', 'tank'],
    ['法力塑身', 'Mind to Matter', '法力塑身'],
    [
      '法力 +250。每 100 最大法力加 6 生命。技能命中英雄永久 +15 法力，冷卻 2 秒。',
      '+250 mana. Gain 6 HP per 100 max mana. Skill hits on heroes add 15 permanent mana every 2s.',
      '法力 +250。每 100 最大法力加 6 生命。技能命中英雄永久 +15 法力，冷却 2 秒。',
    ],
  ),
  breadQ: card(
    'silver',
    ['mage', 'assassin', 'fighter'],
    ['奶油吐司', 'Bread & Butter', '黄油吐司'],
    ['一技能急速 +100。', '+100 Q Haste.', '一技能急速 +100。'],
  ),
  breadE: card(
    'silver',
    ['tank', 'support', 'assassin'],
    ['果醬吐司', 'Bread & Jam', '果酱吐司'],
    ['二技能急速 +100。', '+100 E Haste.', '二技能急速 +100。'],
  ),
  exec: card(
    'silver',
    ['assassin', 'marksman', 'fighter'],
    ['收尾專家', 'Executioner', '收尾专家'],
    [
      '對生命低於 45% 的英雄，直接傷害 +18%。擊殺或助攻返還一、二技能 35% 冷卻。',
      '+18% direct damage to heroes below 45% HP. Takedowns refund 35% of Q and E cooldowns.',
      '对生命低于 45% 的英雄，直接伤害 +18%。击杀或助攻返还一、二技能 35% 冷却。',
    ],
  ),
  firstAid: card(
    'silver',
    ['support', 'tank'],
    ['隨身急救包', 'First-Aid Kit', '随身急救包'],
    [
      '治療與護盾 +25%。在隊友 5 米內施法，雙方獲得 3 秒護盾，值為你最大生命的 6%。冷卻 6 秒。',
      '+25% heals and shields. Cast within 5m of allies to shield them and yourself for 3s (6% of your max HP). 6s cooldown.',
      '治疗与护盾 +25%。在队友 5 米内施法，双方获得 3 秒护盾，值为你最大生命的 6%。冷却 6 秒。',
    ],
  ),
  siege: card(
    'silver',
    ['marksman', 'fighter'],
    ['拆塔回收', 'Dematerialize', '拆塔回收'],
    [
      '對塔傷害 +25%。我方每拆一座塔，永久 +12 適性之力。',
      '+25% turret damage. Gain 12 permanent Adaptive Force per turret your team destroys.',
      '对塔伤害 +25%。我方每拆一座塔，永久 +12 自适应之力。',
    ],
  ),
  evil: card(
    'gold',
    ['mage', 'support'],
    ['惡意滋長', 'Phenomenal Evil', '恶意滋长'],
    [
      '技能命中英雄永久 +3 法強。同一次施法每 1.5 秒可觸發一次。',
      'Skill hits on heroes grant +3 permanent AP. Once per 1.5s per cast.',
      '技能命中英雄永久 +3 法强。同一次施法每 1.5 秒可触发一次。',
    ],
  ),
  duality: card(
    'gold',
    ['fighter', 'marksman', 'mage'],
    ['文武雙修', 'Master of Duality', '文武双修'],
    [
      '普攻 +10 法強，施法 +6 物攻。持續 6 秒，無限疊加。',
      'Attacks grant +10 AP. Casts grant +6 AD. Stacks for 6s with no cap.',
      '普攻 +10 法强，施法 +6 物攻。持续 6 秒，无限叠加。',
    ],
  ),
  siphon: card(
    'gold',
    ['marksman', 'assassin', 'fighter'],
    ['攝魂暴擊', 'Soul Siphon', '摄魂暴击'],
    [
      '暴擊率 +20%。暴擊回復傷害的 15%。擊殺或助攻永久 +2% 暴擊傷害。',
      '+20% crit chance. Heal for 15% of crit damage dealt. Takedowns add 2% permanent crit damage.',
      '暴击率 +20%。暴击回复伤害的 15%。击杀或助攻永久 +2% 暴击伤害。',
    ],
  ),
  scoped: card(
    'gold',
    ['marksman', 'fighter'],
    ['加倍瞄準鏡', 'Scopier Weapons', '加倍瞄准镜'],
    [
      '普攻射程 +1.2 米，近戰改為 +0.6 米。擊殺或助攻永久 +4 物攻。',
      '+1.2m attack range (+0.6m for melee). Takedowns grant +4 permanent AD.',
      '普攻射程 +1.2 米，近战改为 +0.6 米。击杀或助攻永久 +4 物攻。',
    ],
  ),
  vitality: card(
    'gold',
    ['tank', 'fighter', 'support'],
    ['巔峰活力', 'Apex Vitality', '巅峰活力'],
    [
      '擊殺或助攻永久 +90 最大生命，並回復 12% 最大生命。',
      'Takedowns permanently add 90 max HP and restore 12% of max HP.',
      '击杀或助攻永久 +90 最大生命，并回复 12% 最大生命。',
    ],
  ),
  giantSlayer: card(
    'gold',
    ['marksman', 'mage', 'assassin'],
    ['巨人剋星', 'Giant Slayer', '巨人克星'],
    [
      '體型縮小 15%，移速 +12%。敵方英雄最大生命超過你越多，增傷越高，達兩倍時最高 +28%。',
      'Shrink 15%. +12% move speed. Deal more damage to heroes with higher max HP, up to +28% at twice yours.',
      '体型缩小 15%，移速 +12%。敌方英雄最大生命超过你越多，增伤越高，达两倍时最高 +28%。',
    ],
  ),
  spellwake: card(
    'gold',
    ['mage', 'support', 'assassin'],
    ['魔力餘震', 'Spellwake', '魔力余震'],
    [
      '一、二技能瞄準處 0.6 秒後引爆，半徑 2.6 米，魔傷 80 + 等級 × 8 + 40% 法強。冷卻 2 秒。',
      'Q or E triggers a 2.6m blast after 0.6s, dealing 80 + 8 per level + 40% AP magic damage. 2s cooldown.',
      '一、二技能瞄准处 0.6 秒后引爆，半径 2.6 米，魔伤 80 + 等级 × 8 + 40% 法强。冷却 2 秒。',
    ],
  ),
  rabble: card(
    'gold',
    ['tank', 'fighter', 'support'],
    ['越鬧越勇', 'Rabble Rousing', '越闹越勇'],
    [
      '施法回復 4% 最大生命。冷卻 2 秒。',
      'Casting a skill restores 4% of max HP. 2s cooldown.',
      '施法回复 4% 最大生命。冷却 2 秒。',
    ],
  ),
  marksmage: card(
    'gold',
    ['mage', 'support'],
    ['魔法神射手', 'Marksmage', '魔法神射手'],
    [
      '普攻附加相當於 55% 法強的魔傷。',
      'Attacks deal 55% of your AP as bonus magic damage.',
      '普攻附加相当于 55% 法强的魔伤。',
    ],
  ),
  celestial: card(
    'gold',
    ['tank', 'support'],
    ['星辰之軀', 'Celestial Body', '星辰之躯'],
    ['最大生命 +850，造成傷害 -8%。', '+850 max HP. Deal 8% less damage.', '最大生命 +850，造成伤害 -8%。'],
  ),
  withHaste: card(
    'gold',
    ['mage', 'support', 'assassin'],
    ['急速趕路', 'With Haste', '急速赶路'],
    [
      '每點技能急速加 0.5 點移速。',
      'Gain 0.5 move speed per point of Skill Haste.',
      '每点技能急速加 0.5 点移速。',
    ],
  ),
  tapDancer: card(
    'prismatic',
    ['marksman', 'fighter'],
    ['踢踏舞王', 'Tap Dancer', '踢踏舞王'],
    [
      '普攻 +12 移速，持續 5 秒，無限疊加。額外移速的 30% 轉為攻速。',
      'Attacks grant +12 move speed for 5s, stacking without limit. Convert 30% of bonus move speed to attack speed.',
      '普攻 +12 移速，持续 5 秒，无限叠加。额外移速的 30% 转为攻速。',
    ],
  ),
  symphony: card(
    'prismatic',
    ['fighter', 'marksman'],
    ['戰鼓齊鳴', 'Symphony of War', '战鼓齐鸣'],
    [
      '命中英雄 +4% 攻速、+5 適性之力，持續 6 秒。滿 12 層再加 12% 全能吸血、1.0 米射程。',
      'Hero hits grant +4% attack speed and +5 Adaptive Force for 6s. At 12 stacks, gain 12% omnivamp and +1.0m range.',
      '命中英雄 +4% 攻速、+5 自适应之力，持续 6 秒。满 12 层再加 12% 全能吸血、1.0 米射程。',
    ],
  ),
  curse: card(
    'prismatic',
    ['tank', 'fighter', 'mage'],
    ['咒印豐收', 'Cursed Harvest', '咒印丰收'],
    [
      '傷害英雄加 1 層咒印，冷卻 2 秒。擊殺或助攻加 3 層。每層永久 +2 物攻、+3 法強、+18 生命。',
      'Damage a hero for 1 curse stack every 2s. Takedowns add 3. Each stack adds 2 AD, 3 AP and 18 HP permanently.',
      '伤害英雄加 1 层咒印，冷却 2 秒。击杀或助攻加 3 层。每层永久 +2 物攻、+3 法强、+18 生命。',
    ],
  ),
  conduit: card(
    'prismatic',
    ['mage', 'support'],
    ['引火線', 'Infernal Conduit', '引火线'],
    [
      '技能點燃 4 秒，無限疊加。每層每秒造成 12 + 等級 × 2 + 7% 法強的魔傷，一、二技能冷卻各減 0.12 秒。',
      'Skills stack a 4s burn. Each second, each stack deals 12 + 2 per level + 7% AP magic damage and cuts Q/E cooldowns by 0.12s.',
      '技能点燃 4 秒，无限叠加。每层每秒造成 12 + 等级 × 2 + 7% 法强的魔伤，一、二技能冷却各减 0.12 秒。',
    ],
  ),
  goliath: card(
    'prismatic',
    ['tank', 'fighter'],
    ['擎天巨蛙', 'Goliath', '擎天巨蛙'],
    [
      '體型 +45%，最大生命 +38%，適性之力 +20%。',
      '+45% size, +38% max HP and +20% Adaptive Force.',
      '体型 +45%，最大生命 +38%，自适应之力 +20%。',
    ],
  ),
  mysticPunch: card(
    'prismatic',
    ['fighter', 'marksman', 'assassin'],
    ['秘術衝拳', 'Mystic Punch', '秘术冲拳'],
    [
      '每次普攻命中，所有技能剩餘冷卻縮短 1.25 秒。',
      'Basic attacks reduce all remaining skill cooldowns by 1.25s on hit.',
      '每次普攻命中，所有技能剩余冷却缩短 1.25 秒。',
    ],
  ),
  gauntlet: card(
    'prismatic',
    ['mage', 'assassin', 'marksman'],
    ['寶石拳套', 'Jeweled Gauntlet', '宝石拳套'],
    [
      '暴擊率 +25%，每 100 法強再加 4%。技能可暴擊，造成 155% 傷害。',
      '+25% crit chance, plus 4% per 100 AP. Skills can crit for 155% damage.',
      '暴击率 +25%，每 100 法强再加 4%。技能可暴击，造成 155% 伤害。',
    ],
  ),
  glassCannon: card(
    'prismatic',
    ['mage', 'marksman', 'assassin'],
    ['玻璃大炮', 'Glass Cannon', '玻璃大炮'],
    [
      '最大生命 -28%。造成傷害 +32%，其中 15% 轉為真傷。',
      '-28% max HP. Deal 32% more damage and convert 15% of the total to true damage.',
      '最大生命 -28%。造成伤害 +32%，其中 15% 转为真伤。',
    ],
  ),
  drawSword: card(
    'prismatic',
    ['marksman', 'fighter'],
    ['拔劍近戰', 'Draw Your Sword', '拔剑近战'],
    [
      '轉為近戰，射程改為 2.4 米。物攻 +30%，最大生命 +25%，攻速 +25%，普攻吸血 +20%。',
      'Become melee with 2.4m range. +30% AD, +25% max HP, +25% attack speed and +20% lifesteal.',
      '转为近战，射程改为 2.4 米。物攻 +30%，最大生命 +25%，攻速 +25%，普攻吸血 +20%。',
    ],
  ),
  dashing: card(
    'prismatic',
    ['assassin', 'fighter', 'mage'],
    ['施法疾走', 'Dashing', '施法疾走'],
    [
      '一、二技能急速 +60。每次施法加 28% 移速，持續 1.5 秒。',
      '+60 Q and E Haste. Each cast grants +28% move speed for 1.5s.',
      '一、二技能急速 +60。每次施法加 28% 移速，持续 1.5 秒。',
    ],
  ),
  overclock: card(
    'prismatic',
    ['mage', 'support', 'assassin'],
    ['超頻時鐘', 'Overclock', '超频时钟'],
    [
      '技能急速 +40。計入急速後，一、二技能冷卻縮短 1.0 秒。',
      '+40 Skill Haste. After Haste, reduce Q and E cooldowns by 1.0s.',
      '技能急速 +40。计入急速后，一、二技能冷却缩短 1.0 秒。',
    ],
  ),
  eureka: card(
    'prismatic',
    ['mage', 'support'],
    ['靈光乍現', 'Eureka', '灵光乍现'],
    [
      '每滿 4 點法強，技能急速 +1。',
      'Gain 1 Skill Haste for every 4 AP.',
      '每满 4 点法强，技能急速 +1。',
    ],
  ),
  windup: card(
    'gold',
    ['mage', 'fighter', 'tank'],
    ['永動發條', 'Perpetual Windup', '永动发条'],
    [
      '技能每命中一名敵方英雄，永久獲得 2 點技能急速。',
      'Each skill hit on an enemy hero grants +2 permanent Skill Haste.',
      '技能每命中一名敌方英雄，永久获得 2 点技能急速。',
    ],
  ),
  axiomSurge: card(
    'gold',
    ['assassin', 'mage', 'support'],
    ['終極狂潮', 'Axiom Surge', '终极狂潮'],
    [
      '大招急速 +60。擊殺或助攻時，大招剩餘冷卻縮短 10 秒。',
      '+60 Ultimate Haste. Takedowns reduce your remaining ultimate cooldown by 10s.',
      '大招急速 +60。击杀或助攻时，大招剩余冷却缩短 10 秒。',
    ],
  ),
}
