import type { Cosmetic } from '../meta/cosmetics.ts'
import type { Lang } from '../sim/types.ts'
import type { Gift, SocialAction, SocialReply, SocialState } from '../social.ts'

export interface SocialPane {
  lang: Lang
  state: SocialState
  busy: boolean
  run(action: SocialAction, success?: string): Promise<SocialReply>
  gift(name: string): void
  confirm(text: string, action: SocialAction, success?: string): void
  join(id: string): void
  equip(item: Cosmetic): boolean
  reveal(gift: Gift): void
  back(): void
  refresh(): void
  message(text: string): void
}
