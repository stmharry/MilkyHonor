import type { HeroId } from '../sim/types.ts'

export const VOICE_CUES = ['select', 'ultimate', 'kill'] as const
export type VoiceCue = (typeof VOICE_CUES)[number]

/** Relative to the game shell on Pages, LAN and an installed PWA. */
export function voiceURL(hero: HeroId, cue: VoiceCue) {
  return './voices/' + hero + '/' + cue + '.mp3'
}

// Recordings are in Mandarin in every locale. Keep performance direction and
// provider configuration out of the game bundle.
export const voiceLines = {
  frog: { select: '嘎嘎滴辣蝦！', ultimate: '安迪？', kill: '俺滴蝦呢？' },
  powder: { select: '咋又是左手套！', ultimate: '都過來！包餃子！', kill: '哎呀，露餡兒了。' },
  bean: { select: '卡腳塞！煞不住！', ultimate: '蹦、蹦、完蛋啦！', kill: '喔，你是煞車。' },
  sigma: { select: '哥，你睡了七年。', ultimate: '你沒卡。我按的。', kill: '現在才痛喔？' },
  dog: { select: '汪！丟我！丟我！', ultimate: '開門！我是包裹！', kill: '欸，換你裝死喔？' },
  cat: { select: '摸一下，手留下！', ultimate: '一、二、三。拆。', kill: '氣不氣，小哥哥？' },
  mouse: { select: '恭喜！您被扣款啦！', ultimate: '分六期！越繳越多！', kill: '妙哇！死後照扣！' },
  rabbit: { select: '全網呼叫奶家人！', ultimate: '一跳！二跳！三跳加單！', kill: '本人不在，墓碑代收。' },
  rooster: { select: '鬧鈴變形，朕請假。', ultimate: '上朝啦！', kill: '准你長眠。' },
  fish: { select: '誰往河裡擱薑絲！', ultimate: '進圈，急凍保鮮！', kill: '喲，挺新鮮。' },
  soy: { select: '這鍋湯，咋在瞪我？', ultimate: '自己人補！外人吐！', kill: '限奶酶，夠味吧？' },
  tea: { select: '歡迎歡迎，歡迎我！', ultimate: '三個我！全炸啦！', kill: '謝謝謝謝，炸見！' },
  little: { select: '你先說，我原創！', ultimate: '戲弄壁諾機！', kill: '欸，這招我不學。' },
  egg: { select: '選擇你的奶伴！', ultimate: '死掉要先請假。', kill: '嗯，准假。' },
  veil: { select: '我進門了。脖子還沒。', ultimate: '領口，開到腳。', kill: '褲子也要留？' },
  bottle: { select: '您好，急救請按奶。', ultimate: '您已加奶，加蓋。', kill: '抱歉，餘命不足。' },
  trickster: { select: '嘿嘿，來拔蔥啊！', ultimate: '一棵蔥，連環轟！', kill: '捧腹大笑！' },
} as const satisfies Record<HeroId, Record<VoiceCue, string>>
