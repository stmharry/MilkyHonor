import type { ClassId, Difficulty, Lane, Mode, Spell, Words } from '../sim/types.ts'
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
  duel: ['單挑訓練場', 'Duel arena', '单挑训练场'],
  classic: ['經典峽谷', 'Tea canyon', '经典峡谷'],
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
  easy: ['輕鬆', 'Easy', '轻松'],
  normal: ['標準', 'Normal', '标准'],
  hard: ['挑戰', 'Hard', '挑战'],
} satisfies Record<Difficulty, Words>
export const portrait = (id: string) => './portraits/' + id + '.webp'
