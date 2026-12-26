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
  frog: { select: '我在想，先打誰。', ultimate: '天墜拳，接好！', kill: '嗯，想好了。' },
  powder: { select: '星星，我自己拉。', ultimate: '落日牽星！', kill: '抱歉，手滑。' },
  bean: { select: '我用滾的，比較快。', ultimate: '沙浪，翻三圈！', kill: '煞車在哪？' },
  sigma: { select: '你慢了，半秒。', ultimate: '停。明天借我！', kill: '你還在昨天。' },
  dog: { select: '聞到了，草裡那個。', ultimate: '風信快遞，簽收！', kill: '記得給好評喔。' },
  cat: { select: '噓，屋頂見。', ultimate: '千簷踏雪！', kill: '第九條命呢？' },
  mouse: { select: '先說好，利息另計。', ultimate: '利滾利，收錢啦！', kill: '零錢我收下了。' },
  rabbit: { select: '月亮，借我踩一下。', ultimate: '望月連環！', kill: '比月光快一點。' },
  rooster: { select: '鬧鐘，交給我。', ultimate: '天亮啦！', kill: '賴床，扣一分。' },
  fish: { select: '水溫，剛剛好。', ultimate: '滿潮之夜！', kill: '你忘了換氣。' },
  soy: { select: '湯還燙，慢點喝。', ultimate: '萬藥回春！', kill: '湯，一滴沒灑。' },
  tea: { select: '看清楚，哪個是我？', ultimate: '海市蜃樓！', kill: '你追的是影子。' },
  little: { select: '我也會。等一下。', ultimate: '再來！再來！', kill: '咦？學得太像了。' },
  egg: { select: '別催，我在孵。', ultimate: '朝陽再起！', kill: '殼都沒破。' },
  veil: { select: '低頭，剪個線頭。', ultimate: '天衣無縫！', kill: '縫好了。下一位。' },
  bottle: { select: '脈搏，讓我聽聽。', ultimate: '萬家燈火！', kill: '這次，沒開藥。' },
  trickster: { select: '風向，對我有利。', ultimate: '大地開花！', kill: '你還敢深呼吸？' },
} as const satisfies Record<HeroId, Record<VoiceCue, string>>
