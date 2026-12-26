import { tr } from '../i18n.ts'
import { heroes } from '../sim/heroes.ts'
import type { Lang, Unit } from '../sim/types.ts'
import { withoutDirections } from './voice-line.ts'

// Strip entire directions so a bogus "[whispering]" isn't read out as part
// of the name. NFKC folds compatibility brackets and circled letters first.
// The last pass also removes malformed, nested or unmatched delimiters.
export function spokenName(input: string) {
  const name = withoutDirections(input.normalize('NFKC'))
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ')
    .replace(/[$&]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
  const short = [...name].slice(0, 16).join('').trim()
  return /[\p{L}\p{N}]/u.test(short) ? short : ''
}

export function castName(lang: Lang, u: Unit, withHero = false): string | undefined {
  if (!u.hero || !Object.hasOwn(heroes, u.hero)) return
  const catalogue = heroes[u.hero].name
  const hero = tr(lang, catalogue)
  if (u.bot || !u.name) return hero
  const name = spokenName(u.name)
  if (!name || catalogue.some((entry) => spokenName(entry).toLowerCase() === name.toLowerCase())) return hero
  if (!withHero) return name
  return lang === 'en' ? name + ' on ' + hero : name + '的' + hero
}
