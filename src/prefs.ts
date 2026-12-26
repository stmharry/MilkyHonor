import {
  DIFFICULTIES,
  HERO_IDS,
  SPELLS,
  type Difficulty,
  type HeroId,
  type Lang,
  type Mode,
  type Spell,
} from './sim/types.ts'
import type { Quality } from './view/surface.ts'

export type Prefs = {
  lang: Lang
  hero: HeroId
  mode: Mode
  spell: Spell
  name: string
  difficulty: Difficulty
  quality: Quality
  muted: boolean
  heroVoices: boolean
  music: number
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
  muted: false,
  heroVoices: true,
  music: 0.21,
  effects: 0.55,
}
function read(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!v) return { ...fallback }
    const value = <T>(choices: readonly T[], x: T, base: T) => (choices.includes(x) ? x : base)
    const volume = (x: number, d: number) => (Number.isFinite(x) && x >= 0 && x <= 1 ? x : d)
    return {
      lang: value(['tw', 'en', 'cn'] as const, v.lang, 'tw'),
      hero: value(HERO_IDS, v.hero, 'frog'),
      mode: value(['classic', 'aram', 'duel'] as const, v.mode, 'duel'),
      spell: value(SPELLS, v.spell, 'flash'),
      name: typeof v.name === 'string' ? v.name.trim().slice(0, 14) : '',
      difficulty: value(DIFFICULTIES, v.difficulty, 'normal'),
      quality: value(['auto', 'detail', 'battery'] as const, v.quality, 'auto'),
      muted: v.muted === true,
      heroVoices: v.heroVoices !== false,
      music: volume(v.music, 0.21),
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
