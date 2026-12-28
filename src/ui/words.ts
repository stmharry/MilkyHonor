import { tx } from '../i18n.ts'
import { difficultyScaling } from '../sim/rules.ts'
import type { ClassId, Difficulty, Lane, Lang, Mode, Spell, Words } from '../sim/types.ts'
export const enableSound: Words = ['點擊開啟聲音', 'Tap to enable sound', '点击开启声音']
export const roles: Record<ClassId, Words> = {
  fighter: ['戰士', 'Fighter', '战士'],
  tank: ['坦克', 'Tank', '坦克'],
  mage: ['法師', 'Mage', '法师'],
  support: ['輔助', 'Support', '辅助'],
  assassin: ['刺客', 'Assassin', '刺客'],
  marksman: ['射手', 'Marksman', '射手'],
}
export const lanes: Record<Lane, Words> = {
  clash: ['對抗路', 'Clash', '对抗路'],
  mid: ['中路', 'Mid', '中路'],
  farm: ['發育路', 'Farm', '发育路'],
  jungle: ['打野', 'Jungle', '打野'],
  roam: ['遊走', 'Roam', '游走'],
}
export const modes: Record<Mode, Words> = {
  aram: ['單中大亂鬥', 'ARAM', '单中大乱斗'],
  duel: ['單挑訓練場', 'Duel arena', '单挑训练场'],
  classic: ['經典峽谷', 'Classic Canyon', '经典峡谷'],
}
export const spells: Record<Spell, Words> = {
  flash: ['閃現', 'Flash', '闪现'],
  smite: ['懲擊', 'Smite', '惩击'],
  execute: ['斬殺', 'Execute', '斩杀'],
  heal: ['治療', 'Heal', '治疗'],
  cleanse: ['淨化', 'Cleanse', '净化'],
  weaken: ['弱化', 'Weaken', '弱化'],
}
export const spellDetails: Record<Spell, Words> = {
  flash: [
    '向指定方向瞬移，可越牆。',
    'Blink in a chosen direction, crossing walls.',
    '向指定方向瞬移，可越墙。',
  ],
  smite: [
    '重擊野怪，或傷害並緩速附近敵人。',
    'Strike a monster or hit and slow a nearby rival.',
    '重击野怪，或伤害并减速附近敌人。',
  ],
  execute: [
    '按附近敵人已損失的生命造成傷害。',
    'Finish nearby foes based on their missing health.',
    '按附近敌人已损失的生命造成伤害。',
  ],
  heal: [
    '為自己和身邊隊友治療並加速。',
    'Heal and hasten nearby allies and yourself.',
    '为自己和身边队友治疗并加速。',
  ],
  cleanse: ['解除控制，短暫免控。', 'Break free and briefly resist crowd control.', '解除控制，短暂免控。'],
  weaken: [
    '降低周圍敵人的輸出，強化自身減傷。',
    'Reduce enemy damage and toughen up.',
    '降低周围敌人的输出，强化自身减伤。',
  ],
}
export const difficulty = {
  novice: ['入門', 'Novice', '入门'],
  easy: ['簡單', 'Easy', '简单'],
  normal: ['標準', 'Normal', '标准'],
  hard: ['困難', 'Hard', '困难'],
} satisfies Record<Difficulty, Words>
export const portrait = (id: string) => './portraits/' + id + '.webp'

function percent(factor: number) {
  if (factor === 1) return '100%'
  return (factor > 1 ? '+' : '−') + Math.abs(Math.round((factor - 1) * 100)) + '%'
}

export function difficultyBonus(lang: Lang, tier: Difficulty) {
  const { human, ai, aiDefense } = difficultyScaling(tier)
  if (tier === 'normal') return tx(lang, '標準 100%', 'Normal 100%', '标准 100%')
  if (tier === 'hard')
    return 'AI ' + percent(ai) + ' · ' + tx(lang, '雙防', 'DEF', '双防') + ' ' + percent(aiDefense)
  return tx(lang, '玩家', 'Players') + ' ' + percent(human) + ' · AI ' + percent(ai)
}

export function difficultyDetails(lang: Lang, tier: Difficulty) {
  const { human, ai, aiDefense } = difficultyScaling(tier)
  const players = percent(human),
    bots = percent(ai),
    defense = percent(aiDefense)
  return tx(
    lang,
    `生命、物攻與法強為玩家 ${players}、電腦 ${bots}。電腦物防與法防 ${defense}。`,
    `HP, attack and magic power are ${players} for players and ${bots} for bots. Bot armor and magic resistance are ${defense}.`,
    `生命、物攻与法强为玩家 ${players}、电脑 ${bots}。电脑物防与法防 ${defense}。`,
  )
}
