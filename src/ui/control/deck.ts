import { tr, tx } from '../../i18n.ts'
import { heroes } from '../../sim/heroes.ts'
import { items } from '../../sim/items.ts'
import type { Lang, Spell, Unit, Words } from '../../sim/types.ts'
import { icon } from '../icons.ts'
import { keys, slots, type Key } from './input.ts'

const spells: Record<Spell, Words> = {
  flash:['閃現','Flash','闪现'], smite:['懲擊','Smite','惩击'], execute:['斬殺','Execute','斩杀'],
  heal:['治療','Heal','治疗'], cleanse:['淨化','Cleanse','净化'], weaken:['弱化','Weaken','弱化']
}
const padHints: Record<Key,string> = {
  attack:'RT', last:'X', push:'Y', q:'RB', e:'LB', r:'LT',
  recall:'←', heal:'↓', spell:'↑', active:'→'
}

export function activeItem(me:Unit) {
  return me.items.find(id => items[id]?.active)
}

export function cooldown(k:Key, u:Unit, now:number) {
  switch(k) {
    case 'recall': return Math.max(u.recallUntil - now,0)
    case 'heal': return u.healCd
    case 'active': return u.activeCd
    case 'spell': return u.spellCd
    case 'q': case 'e': case 'r': return u.cd[slots[k]]
    default: return u.attackCd
  }
}

export function unavailable(k:Key,u:Unit,now:number) {
  if (u.hp <= 0 || (u.buffs.stasis?.until ?? 0) > now) return true
  if (k === 'spell' && u.spell === 'cleanse') return false
  if ((u.buffs.stun?.until ?? 0) > now || (u.buffs.airborne?.until ?? 0) > now) return true
  return k in slots && (u.buffs.silence?.until ?? 0) > now
}

function makeButton(key:Key) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'mc-btn mc-' + key
  btn.dataset.command = key
  btn.innerHTML = '<span class="mc-face"></span><span class="mc-clock"></span><span class="mc-count"></span><span class="mc-caption"></span><kbd></kbd><span class="mc-cost"></span>'
  return {
    btn, face:btn.querySelector('.mc-face')!, count:btn.querySelector('.mc-count')!,
    caption:btn.querySelector('.mc-caption')!, hint:btn.querySelector('kbd')!,
    cost:btn.querySelector('.mc-cost')!, remaining:0, duration:0, key
  }
}

export class Deck {
  root = document.createElement('div')
  stick: HTMLElement
  field: HTMLElement
  cancel: HTMLElement
  buttons = (Object.keys(keys) as Key[]).map(makeButton)
  private signature = ''

  constructor(host:HTMLElement) {
    this.root.className = 'mc-controls'
    this.root.innerHTML = `
      <div class="mc-field"><div class="mc-stick">
        <svg viewBox="0 0 100 100" fill="#fff1bb" aria-hidden="true">
          <path d="M46 9 50 4 54 9 50 13Z M9 46 13 50 9 54 4 50Z M46 91 50 87 54 91 50 96Z M91 46 96 50 91 54 87 50Z"/>
        </svg>
        <i></i>
      </div></div>
      <div class="mc-fan">
        <svg viewBox="0 0 460 405" aria-hidden="true" fill="none">
          <path d="M57 329 A266 266 0 0 1 254 28" stroke="#071d29" stroke-opacity=".55" stroke-width="10"/>
          <path d="M57 329 A266 266 0 0 1 254 28" stroke="#f6d591" stroke-width="2"/>
          <path d="M70 329 A253 253 0 0 1 254 42" stroke="#ffebbe" stroke-width="5" stroke-dasharray="1 8"/>
          <path d="M204 343 A141 141 0 0 1 402 159" stroke="#1b3641" stroke-width="7"/>
          <path d="M204 343 A141 141 0 0 1 402 159" stroke="#ffe3a2" stroke-width="2"/>
        </svg>
      </div>
      <div class="mc-belt"></div>
      <div class="mc-cancel" hidden>${icon('close')}<span></span></div>`
    this.field = this.root.querySelector('.mc-field')!
    this.stick = this.root.querySelector('.mc-stick')!
    this.cancel = this.root.querySelector('.mc-cancel')!
    const belt = this.root.querySelector('.mc-belt')!, fan = this.root.querySelector('.mc-fan')!
    for (const {key,btn} of this.buttons)
      (['active','heal','spell','recall'].includes(key) ? belt : fan).append(btn)
    host.append(this.root)
  }

  private label(me:Unit, lang:Lang, pad:boolean, item?:string) {
    const { hero,spell } = me
    const labels = {
      attack:tx(lang,'普攻','Attack'), last:tx(lang,'補刀','Last hit','补刀'), push:tx(lang,'推塔','Tower'),
      recall:tx(lang,'回城','Recall'), heal:tx(lang,'恢復','Regen','恢复'), spell:tr(lang,spells[spell]),
      active:item ? tr(lang,items[item].name) : tx(lang,'裝備','Item','装备')
    }
    this.cancel.querySelector('span')!.textContent = tx(lang,'取消','Cancel')
    this.root.classList.toggle('mc-pad',pad)
    for (const {key,face,caption,hint,cost,btn} of this.buttons) {
      const skill = key in slots ? heroes[hero!].skills[slots[key as keyof typeof slots]] : undefined
      const name = skill ? tr(lang,skill.name) : labels[key as keyof typeof labels]
      const glyph = skill ? hero + '-' + slots[key as keyof typeof slots] :
        key === 'spell' ? spell : key === 'active' && item ? 'item-' + item : key
      face.innerHTML = icon(glyph,64)
      const shortcut = pad ? padHints[key] : key === 'attack' ? tx(lang,'空白','Space','空格') : keys[key].slice(3)
      hint.textContent = shortcut
      btn.setAttribute('aria-label',name + ' (' + shortcut + ')')
      btn.title = skill ? name + ' · ' + tr(lang,skill.desc) : name
      btn.hidden = key === 'active' && !item
      cost.textContent = skill && skill.cost ? String(skill.cost) : ''
      caption.textContent = skill || key === 'attack' ? '' : key === 'active' ? tx(lang,'裝備','Item','装备') : name
    }
  }

  draw(me:Unit, now:number, lang:Lang, pad:boolean, pressed:Set<Key>) {
    const item = activeItem(me)
    const signature = [lang,me.hero,me.spell,item,pad].join('/')
    if (signature !== this.signature) {
      this.signature = signature
      this.label(me,lang,pad,item)
    }
    for (const b of this.buttons) {
      const {key,btn} = b
      const cd = Math.max(0,cooldown(key,me,now))
      const basic = key === 'attack' || key === 'last' || key === 'push'
      const dry = key in slots && me.mp < heroes[me.hero!].skills[slots[key as keyof typeof slots]].cost
      const muted = unavailable(key,me,now)
      const disabled = muted || dry || (!basic && cd > 0)
      if (btn.ariaDisabled !== String(disabled)) btn.ariaDisabled = String(disabled)
      btn.classList.toggle('mc-dry',dry)
      btn.classList.toggle('mc-muted',muted)
      btn.classList.toggle('mc-held',pressed.has(key))
      if (cd === b.remaining) continue
      // Measure actual cooldowns after haste, including item / summoner reductions.
      if (cd > b.remaining) b.duration = Math.max(cd,b.duration)
      b.remaining = cd
      if (!cd) b.duration = 0
      btn.classList.toggle('mc-cooling',cd > 0)
      btn.classList.toggle('mc-ready',!basic && !disabled && key !== 'recall')
      btn.style.setProperty('--mc-time',cd ? (cd / b.duration * 360).toFixed(1) + 'deg' : '0deg')
      if (!basic) {
        const text = cd <= 0 ? '' : cd < 1 ? (Math.ceil(cd*10)/10).toFixed(1) : String(Math.ceil(cd))
        if (b.count.textContent !== text) b.count.textContent = text
      }
    }
  }
}
