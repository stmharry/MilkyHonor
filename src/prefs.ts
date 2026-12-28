import {
  DIFFICULTIES,
  HERO_IDS,
  LANES,
  SPELLS,
  type Difficulty,
  type HeroId,
  type Lane,
  type Lang,
  type Mode,
  type Spell,
  type Words,
} from './sim/types.ts'
import type { Quality } from './view/surface.ts'
import { musicMode, type MusicMode } from './view/music.ts'
import { faceProfiles, validFace, type FaceProfile, type PadFace } from './ui/control/pad-face.ts'

export const qualityNames: Record<Quality, Words> = {
  auto: ['自動', 'Auto', '自动'],
  detail: ['精緻', 'Detail', '精致'],
  battery: ['省電', 'Battery', '省电'],
}

export const showFpsLabel: Words = ['顯示 FPS', 'Show FPS', '显示帧率']

export type Prefs = {
  lang: Lang
  hero: HeroId
  duelOpponent?: HeroId
  lane?: Lane
  mode: Mode
  spell: Spell
  name: string
  difficulty: Difficulty
  quality: Quality
  showFps: boolean
  haptics: boolean
  padFace?: PadFace
  padFaceProfile?: FaceProfile
  swapXY?: boolean
  muted: boolean
  heroVoices: boolean
  music: number
  musicMode: MusicMode
  effects: number
}
const key = 'milky-honor.preferences.1'
const fallback: Prefs = {
  lang: 'tw',
  hero: 'frog',
  mode: 'classic',
  spell: 'flash',
  name: '',
  difficulty: 'normal',
  quality: 'auto',
  showFps: false,
  haptics: false,
  muted: false,
  heroVoices: true,
  music: 0.21,
  musicMode: 'auto',
  effects: 0.55,
}
function read(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!v) return { ...fallback }
    const value = <T>(choices: readonly T[], x: T, base: T) => (choices.includes(x) ? x : base)
    const volume = (x: number, d: number) => (Number.isFinite(x) && x >= 0 && x <= 1 ? x : d)
    const padFaceProfile = faceProfiles.find((profile) => profile === v.padFaceProfile)
    const padFace = validFace(v.padFace) && (!v.padFaceProfile || padFaceProfile) ? v.padFace : undefined
    return {
      lang: value(['tw', 'en', 'cn'] as const, v.lang, 'tw'),
      hero: value(HERO_IDS, v.hero, 'frog'),
      duelOpponent: HERO_IDS.find((id) => id === v.duelOpponent),
      lane: LANES.find((lane) => lane === v.lane),
      mode: value(['classic', 'aram', 'duel'] as const, v.mode, 'duel'),
      spell: value(SPELLS, v.spell, 'flash'),
      name: typeof v.name === 'string' ? [...v.name.trim()].slice(0, 14).join('') : '',
      difficulty: value(DIFFICULTIES, v.difficulty, 'normal'),
      quality: value(['auto', 'detail', 'battery'] as const, v.quality, 'auto'),
      showFps: v.showFps === true,
      haptics: v.haptics === true,
      padFace,
      padFaceProfile: padFace && padFaceProfile,
      swapXY: !padFace && v.swapXY === true ? true : undefined,
      muted: v.muted === true,
      heroVoices: v.heroVoices !== false,
      music: volume(v.music, 0.21),
      musicMode: musicMode(v.musicMode),
      effects: volume(v.effects, 0.55),
    }
  } catch {
    return { ...fallback }
  }
}
export const prefs = read()
export function savePrefs() {
  try {
    localStorage.setItem(key, JSON.stringify(prefs))
  } catch {
    /* Memory-only preferences on locked-down browsers. */
  }
}
