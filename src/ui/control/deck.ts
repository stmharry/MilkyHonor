import { tr, tx } from '../../i18n.ts'
import { heroes } from '../../sim/heroes.ts'
import { items } from '../../sim/items.ts'
import type { Lang, Unit } from '../../sim/types.ts'
import { icon } from '../icons.ts'
import { castIntent, keys, slots, type Key } from './input.ts'

import {spells} from '../words.ts'
import { glyphs, type PadLayout } from './pad.ts'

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
  if ((u.buffs.fear?.until ?? 0) > now || u.state.maiShakeUntil > now + 1e-7) return true
  if ((u.buffs.stun?.until ?? 0) > now || (u.buffs.airborne?.until ?? 0) > now) return true
  return k in slots && (u.buffs.silence?.until ?? 0) > now
}

function makeButton(key:Key) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'mc-btn mc-' + key
  btn.dataset.command = key
  btn.innerHTML = '<span class="mc-face"></span><span class="mc-clock"></span><span class="mc-count"></span><span class="mc-caption"></span><kbd></kbd><span class="mc-cost"></span>'
  // Update the same text node through every cooldown, including the first.
  const count = document.createTextNode('')
  btn.querySelector('.mc-count')!.append(count)
  return {
    btn, face:btn.querySelector('.mc-face')!, count,
    caption:btn.querySelector('.mc-caption')!, hint:btn.querySelector('kbd')!,
    cost:btn.querySelector('.mc-cost')!, remaining:0, duration:0, degrees:-1, pulseUntil:0, key
  }
}

export class Deck {
  root = document.createElement('div')
  stick: HTMLElement
  travel: HTMLElement
  limit: HTMLElement
  field: HTMLElement
  cancel: HTMLElement
  buttons:ReturnType<typeof makeButton>[]
  private signature = ''
  private aliveAtDeaths = -1
  private notice: HTMLElement
  private clearNotice = 0

  constructor(host:HTMLElement, actions:Key[], private online=false) {
    this.buttons = actions.map(makeButton)
    this.root.className = 'mc-controls'
    this.root.innerHTML = `
      <div class="mc-field"><div class="mc-travel"></div><div class="mc-stick">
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
      <span class="mc-notice" role="status"></span>
      <div class="mc-cancel" hidden>${icon('close')}<span></span><b></b><strong></strong></div>
      <div class="mc-limit" aria-hidden="true" hidden></div>`
    this.field = this.root.querySelector('.mc-field')!
    this.stick = this.root.querySelector('.mc-stick')!
    this.travel = this.root.querySelector('.mc-travel')!
    this.limit = this.root.querySelector('.mc-limit')!
    this.cancel = this.root.querySelector('.mc-cancel')!
    this.notice = this.root.querySelector('.mc-notice')!
    const belt = this.root.querySelector('.mc-belt')!, fan = this.root.querySelector('.mc-fan')!
    for (const {key,btn} of this.buttons)
      (['active','heal','spell','recall'].includes(key) ? belt : fan).append(btn)
    host.append(this.root)
  }

  private label(me:Unit, lang:Lang, pad:PadLayout | false, item?:string) {
    const { hero,spell } = me
    const labels = {
      attack:tx(lang,'普攻','Attack'), last:tx(lang,'補刀','Last hit','补刀'), push:tx(lang,'推塔','Tower'),
      recall:tx(lang,'回城','Recall'), heal:tx(lang,'恢復','Regen','恢复'), spell:tr(lang,spells[spell]),
      active:item ? tr(lang,items[item].name) : tx(lang,'裝備','Item','装备')
    }
    const hints = pad && glyphs(pad)
    this.cancel.querySelector('b')!.textContent = tx(lang,'拉出圈外取消','Drag out to cancel','拖出圈外取消')
    this.cancel.querySelector('strong')!.textContent = tx(lang,'鬆手取消','Release to cancel','松开取消')
    this.cancel.querySelector('span')!.textContent = hints
      ? tx(lang,'按 '+hints.cancel+' 取消',hints.cancel+' Cancel','按 '+hints.cancel+' 取消')
      : tx(lang,'取消','Cancel')
    this.root.classList.toggle('mc-pad',!!pad)
    for (const {key,face,caption,hint,cost,btn} of this.buttons) {
      const skill = key in slots ? heroes[hero!].skills[slots[key as keyof typeof slots]] : undefined
      const name = skill ? tr(lang,skill.name) : labels[key as keyof typeof labels]
      const glyph = skill ? hero + '-' + slots[key as keyof typeof slots] :
        key === 'spell' ? spell : key === 'active' && item ? 'item-' + item : key
      face.innerHTML = icon(glyph,64)
      const shortcut = hints ? hints[key] : key === 'attack' ? tx(lang,'空白','Space','空格') : keys[key].slice(3)
      hint.textContent = shortcut
      btn.setAttribute('aria-label',name + ' (' + shortcut + ')')
      btn.title = skill ? name + ' · ' + tr(lang,skill.desc) : name
      btn.hidden = key === 'active' && !item
      cost.textContent = skill && skill.cost ? String(skill.cost) : ''
      caption.textContent = skill || key === 'attack' ? '' : key === 'active' ? tx(lang,'裝備','Item','装备') : name
    }
  }

  draw(me:Unit, now:number, lang:Lang, pad:PadLayout | false, pressed:Set<Key>, queued?:Key) {
    const item = activeItem(me)
    // A snapshot may skip the entire death and respawn interval.
    const sameLife = me.hp > 0 && this.aliveAtDeaths === me.score.deaths
    this.aliveAtDeaths = me.hp > 0 ? me.score.deaths : -1
    let ready = ''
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
      const readyNow = !muted && !dry && (basic || !cd)
      // Buffering and status taps are accessible before the real ready edge.
      const intent = basic || key === 'recall' ? undefined : castIntent(key,cd,this.online)
      const canTap = readyNow || (me.hp > 0 && (intent === 'cast' ? !dry : !!intent))
      if (btn.ariaDisabled !== String(!canTap)) btn.ariaDisabled = String(!canTap)
      btn.classList.toggle('mc-dry',dry)
      btn.classList.toggle('mc-muted',muted)
      btn.classList.toggle('mc-held',pressed.has(key))
      // Prediction can change the queue between snapshots with the same cooldown.
      btn.classList.toggle('mc-queued',key === queued)
      if (b.pulseUntil && (!readyNow || !sameLife || now >= b.pulseUntil)) {
        b.pulseUntil = 0
        btn.classList.remove('mc-ready')
      }
      if (cd === b.remaining) continue
      if (sameLife && b.remaining > 0 && cd === 0 && readyNow && !basic && key !== 'recall' && !btn.hidden) {
        b.pulseUntil = now + .6
        btn.classList.add('mc-ready')
        if (key in slots) {
          const skill = heroes[me.hero!].skills[slots[key as keyof typeof slots]]
          ready += (ready ? ' · ' : '') + tr(lang,skill.name)
        }
      }
      // Measure actual cooldowns after haste, including item / summoner reductions.
      if (cd > b.remaining) b.duration = Math.max(cd,b.duration)
      b.remaining = cd
      if (!cd) b.duration = 0
      btn.classList.toggle('mc-cooling',cd > 0)
      const degrees = cd ? Math.ceil(cd / b.duration * 360) : 0
      if (degrees !== b.degrees) {
        b.degrees = degrees
        btn.style.setProperty('--mc-time', degrees + 'deg')
      }
      if (!basic) {
        const text = cd <= 0 ? '' : cd < 1 ? (Math.ceil(cd*10)/10).toFixed(1) : String(Math.ceil(cd))
        if (b.count.data !== text) b.count.data = text
      }
    }
    if (ready) {
      this.notice.textContent = ready + tx(lang,' 已就緒',' ready',' 已就绪')
      this.clearNotice = now + 1.5
    } else if (this.clearNotice && (!sameLife || now >= this.clearNotice)) {
      this.notice.textContent = ''
      this.clearNotice = 0
    }
  }
}
