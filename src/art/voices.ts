import type { HeroId, Words } from '../sim/types.ts'

// The player, offline voice bank and release packaging share this list.
// Keep the other recordings in source for future curation.
export const CURATED_VOICE_HEROES: readonly HeroId[] = ['frog', 'powder', 'soy', 'little', 'sigma', 'rabbit', 'rooster', 'veil', 'mai']
export const hasHeroVoice = (hero: HeroId) => CURATED_VOICE_HEROES.includes(hero)

export const VOICE_CUES = ['select', 'ultimate', 'kill'] as const
export type VoiceCue = (typeof VOICE_CUES)[number]

/** Relative to the game shell on Pages, LAN and an installed PWA. */
export function voiceURL(hero: HeroId, cue: VoiceCue) {
  return './voices/' + hero + '/' + cue + '.mp3'
}

// Numbered takes sit beside the primary clip. Keep rotation metadata
// independent from production transcripts and voice-provider configuration.
const family = { select: 2, ultimate: 2, kill: 3 }
const pairs = { select: 2, ultimate: 2, kill: 2 }
const variants: Partial<Record<HeroId, Partial<Record<VoiceCue, number>>>> = {
  frog: family,
  powder: family,
  soy: { select: 6, ultimate: 6, kill: 6 },
  little: family,
  sigma: family,
  rabbit: pairs,
  rooster: { select: 7, ultimate: 6, kill: 6 },
  veil: { select: 5, ultimate: 5, kill: 6 },
  mai: pairs,
}
export function voiceURLs(hero: HeroId, cue: VoiceCue) {
  const primary = voiceURL(hero, cue)
  const count = variants[hero]?.[cue] ?? 1
  return Array.from({ length: count }, (_, i) =>
    i ? primary.slice(0, -4) + '-' + (i + 1) + '.mp3' : primary,
  )
}

// Mai's supplied recordings in playback order. Most takes have no spoken words.
export const maiVoiceDescriptions = {
  select: [
    ['打呼', 'Snoring', '打呼'],
    ['打呼後汪兩聲', 'A snore, then two barks', '打呼后汪两声'],
  ],
  ultimate: [
    ['洗澡時尖叫，水花四濺', 'A bath-time scream and a splash', '洗澡时尖叫，水花四溅'],
    ['鼾聲加速，撲通落水', 'A snore revs up, then a splash', '鼾声加速，扑通落水'],
  ],
  kill: [
    ['玩具吱一聲，繼續打呼', 'A toy squeaks, then back to snoring', '玩具吱一声，继续打呼'],
    ['狗狗在幹嘛？', "What the dog doin'?", '狗狗在干嘛？'],
  ],
} as const satisfies Record<VoiceCue, [Words, Words]>

// Text prompts for the optional authoring tool, not subtitles. Supplied dry
// masters can have different words, including Rabbit’s long selection.
// Four related heroes share the same three primary callouts but use distinct audio.
// Recordings stay the same in every locale. Keep performance direction and
// provider configuration out of the game bundle.
const familyLines = { select: '嘎嘎滴辣蝦！', ultimate: '安迪？', kill: '齁哈哈哈哈！' } as const
export const voiceLines = {
  frog: familyLines,
  powder: familyLines,
  bean: { select: '卡腳塞！煞不住！', ultimate: '蹦、蹦、完蛋啦！', kill: '喔，你是煞車。' },
  sigma: familyLines,
  dog: { select: '汪！丟我！丟我！', ultimate: '開門！我是包裹！', kill: '欸，換你裝死喔？' },
  cat: { select: '摸一下，手留下！', ultimate: '一、二、三。拆。', kill: '氣不氣，小哥哥？' },
  mouse: { select: '恭喜！您被扣款啦！', ultimate: '分六期！越繳越多！', kill: '妙哇！死後照扣！' },
  rabbit: { select: '全網呼叫奶家人！', ultimate: '一跳！二跳！三跳加單！', kill: '本人不在，墓碑代收。' },
  rooster: { select: '全民製作人們大家好，練習兩年半的奶雞報到！', ultimate: '哎呦你幹嘛哈哈喲', kill: '雞你太美！' },
  fish: { select: '誰往河裡擱薑絲！', ultimate: '進圈，急凍保鮮！', kill: '喲，挺新鮮。' },
  soy: {
    select: '我是豆奶，請問有什麼可以幫您？',
    ultimate: '最直白、最直接、一針見血！',
    kill: '對不起，剛才編錯了，下次還敢！',
  },
  tea: { select: '歡迎歡迎，歡迎我！', ultimate: '三個我！全炸啦！', kill: '謝謝謝謝，炸見！' },
  little: familyLines,
  egg: { select: '選擇你的奶伴！', ultimate: '死掉要先請假。', kill: '嗯，准假。' },
  veil: { select: '老鄉，你看我像人，還是像神？', ultimate: '快說！我像不像神？！', kill: '我看你……倒挺像黑屏的。' },
  bottle: { select: '您好，急救請按奶。', ultimate: '您已加奶，加蓋。', kill: '抱歉，餘命不足。' },
  trickster: { select: '嘿嘿，來拔蔥啊！', ultimate: '一棵蔥，連環轟！', kill: '捧腹大笑！' },
  mai: {
    select: maiVoiceDescriptions.select[0][0],
    ultimate: maiVoiceDescriptions.ultimate[0][0],
    kill: maiVoiceDescriptions.kill[0][0],
  },
} as const satisfies Record<HeroId, Record<VoiceCue, string>>
