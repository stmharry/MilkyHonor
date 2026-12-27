import { tr } from '../i18n.ts'
import type { HeroId, Lang, Words } from '../sim/types.ts'
import { frontline } from './copy/frontline.ts'
import { backline } from './copy/backline.ts'
import { mai } from './copy/mai.ts'
import { specialists } from './copy/specialists.ts'
import type { Signatures } from './copy/pool.ts'
import { Rotation } from './rotation.ts'

export const signatures: Record<HeroId, Signatures> = { ...frontline, ...backline, ...specialists, mai }

// Distinct salts keep equal-size pools from playing the same style at once.
export function scriptSalt(lines: Words[]) {
  let salt = 5381
  for (const c of lines[0][0]) salt = (Math.imul(salt, 33) + c.charCodeAt(0)) | 0
  return salt
}

const killCue = [true, false, false] as const
const ultCue = [true, false] as const
const beat = ['fact', 'reaction', 'question', 'fact', 'fact', 'short'] as const
export class Delivery {
  // Author-supplied boundary for a second caster. Never split the rendered
  // copy at punctuation since it may belong to a player or a skill name.
  aside?: string
  private rotation: Rotation
  constructor(
    private lang: Lang,
    seed: number,
  ) {
    this.rotation = new Rotation(seed)
  }

  signature(id: HeroId | undefined, play: 'skill' | 'kill' | 'ultimate') {
    if (!id || !Object.hasOwn(signatures, id)) return
    if (play === 'kill' && !this.rotation.pick(killCue, 71)) return
    if (play === 'ultimate' && !this.rotation.pick(ultCue, 113)) return
    const choices = signatures[id][play]
    return tr(this.lang, this.rotation.pick(choices, scriptSalt(choices)))
  }

  // Let a remarkable play stand on its own sometimes. Keep every confirmed
  // fact, even when the joke drops out of the spoken version.
  say(fact: string, reaction: string, required = false) {
    const style = this.rotation.pick(beat, 103)
    if (style === 'short' && !required) return fact
    this.aside = reaction
    const lead = style === 'reaction' || (style === 'question' && /[？?]$/.test(reaction))
    const parts = lead ? [reaction, fact] : [fact, reaction]
    return parts.filter(Boolean).join(this.lang === 'en' ? ' ' : '')
  }
}
