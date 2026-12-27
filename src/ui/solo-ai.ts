import { tr, tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { DIFFICULTIES, type Difficulty } from '../sim/types.ts'
import { picker } from './fields.ts'
import { difficulty, difficultyBonus, difficultyDetails } from './words.ts'
import './solo-ai.css'

// New rooms start with this preference. Later host changes stay in the room.
export function soloAI(level = prefs.difficulty) {
  const l = prefs.lang
  const title = difficultyDetails(l, level)
  const control = picker(
    tx(l, 'AI 難度', 'AI difficulty', 'AI 难度'),
    `name="difficulty" title="${title}" aria-description="${title}"`,
    DIFFICULTIES.map((value) => ({ value, label: 'AI · ' + tr(l, difficulty[value]) })),
    level,
  )
  return `<div class="solo-ai">${control}<small role="status" data-difficulty-bonus title="${title}">${difficultyBonus(l, level)}</small></div>`
}

// Keep the picker mounted. A change must not re-deal the bench, replace
// in-progress bans, reset scroll, or drop keyboard and controller focus.
export function saveSoloAI(button: HTMLButtonElement): Difficulty {
  const tier = DIFFICULTIES.find((d) => d === button.value) ?? prefs.difficulty
  const scale = button.parentElement!.querySelector<HTMLElement>('[data-difficulty-bonus]')!
  const detail = difficultyDetails(prefs.lang, tier)
  button.setAttribute('aria-description', detail)
  button.title = scale.title = detail
  scale.textContent = difficultyBonus(prefs.lang, tier)
  prefs.difficulty = tier
  savePrefs()
  return tier
}
