import type { Actor, OtherRole } from './contracts.ts'
import { eggArt } from './companions/egg.ts'
import { dogArt } from './companions/hound.ts'
import { maiArt } from './companions/mai.ts'
import { catArt } from './companions/cat.ts'
import { mouseArt } from './companions/mouse.ts'
import { rabbitArt } from './companions/rabbit.ts'
import { fishArt } from './companions/fish.ts'
import { roosterArt } from './companions/rooster.ts'
import { littleArt } from './companions/little.ts'
import { sigmaArt } from './companions/sigma.ts'
import { beanArt } from './companions/bean.ts'
import { tricksterArt } from './companions/trickster.ts'
import { veilArt } from './companions/longtail.ts'
import { soyArt } from './companions/soy.ts'
import { teaArt } from './companions/tea.ts'
import { bottleArt } from './companions/bottle.ts'

const makers:Record<OtherRole,()=>Actor> = {
  egg:eggArt, dog:dogArt, mai:maiArt, rooster:roosterArt, fish:fishArt,
  mouse:mouseArt, cat:catArt, rabbit:rabbitArt,
  little:littleArt, sigma:sigmaArt, bean:beanArt, trickster:tricksterArt, veil:veilArt,
  soy:soyArt, tea:teaArt, bottle:bottleArt,
}
export function companionArt(role:OtherRole):Actor {
  return makers[role]()
}
