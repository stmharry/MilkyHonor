import { COOLDOWN_WINDOW } from '../sim/action-buffer.ts'
import { rotating } from './orient.ts'
import { prefs } from '../prefs.ts'
import type { Bridge } from '../bridge.ts'
import { add, dist } from '../sim/math.ts'
import { heroes } from '../sim/heroes.ts'
import type { Action, Vec } from '../sim/types.ts'
import { activeItem, cooldown, Deck, unavailable } from './control/deck.ts'
import { watchPage } from './control/foreground.ts'
import {
  attackHero, canTarget, castIntent, commands, keys, padButtons, project, slots, throwVector,
  type AttackKey, type CastKey, type CooldownSignal, type Key, type Point, type Shape
} from './control/input.ts'
import { dragLimit, outsideLimit, stickOrigin } from './control/touch-math.ts'
import { single, type PadLayout } from './control/pad.ts'
import { gamepads, PadReader, type PadFrame } from './control/pad-driver.ts'
import './control.css'

type Source = number | string // pointer id, physical key code or pad button
type Cast = {
  key:CastKey; source:Source; shape:Shape; start?:Point; point?:Point
  cancel?:DOMRect; limit?:ReturnType<typeof dragLimit>; distance:number
}
type Joystick = { id:number; center:Point; radius:number; offset?:Point }
type SignalTap = { source:number; start:Point; time:number; id:CooldownSignal }
const skillKeys = ['q','e','r'] as const
const strafeDelay = 125
const directions = ['KeyW','KeyA','KeyS','KeyD']
const zero = {x:0,z:0}
const point = (e:MouseEvent) => ({ x:e.clientX, y:e.clientY })
const combatTarget = (target:EventTarget|null) =>
  target instanceof Element ? target.closest<HTMLElement>('.mc-btn,.mc-field') : null

export class Control {
  private deck:Deck
  private actions:Key[]
  private events = new AbortController()
  private held = new Set<string>()
  private attacks = new Map<Source,AttackKey>()
  private attackKey:AttackKey = 'attack'
  private nextAttack = 0
  private captures = new Map<number,HTMLElement>()
  private joystick?:Joystick
  private cast?:Cast
  private signalTap?:SignalTap
  private movement = zero
  private destination = false
  private blurred = false
  private pad:PadLayout | false = false
  private padIdentity?:string
  private localReader?:PadReader
  private drawnStick?:Point
  private padLeft:Point | null = null
  private padRight:Point | null = null
  private padHeld = new Set<number>()
  private waitNeutral = false
  private dPressedAt?:number

  constructor(private host:HTMLElement, private bridge:Bridge, externalPad = false) {
    if (!externalPad) this.localReader = new PadReader()
    this.actions = commands(bridge.mode)
    this.deck = new Deck(host,this.actions,bridge.online)
    const {signal} = this.events
    const {root} = this.deck
    // Pointer events drive combat. Cancel each native touch before iOS starts the loupe.
    root.addEventListener('touchstart',e => {
      if (combatTarget(e.target)) e.preventDefault()
    },{signal,passive:false})
    root.addEventListener('pointerdown',this.down,{signal})
    root.addEventListener('lostpointercapture',this.cancelPointer,{signal})
    window.addEventListener('pointermove',this.drag,{signal})
    window.addEventListener('pointerup',this.up,{signal})
    window.addEventListener('pointercancel',this.cancelPointer,{signal})
    window.addEventListener('pointerdown',this.rightClick,{signal})
    window.addEventListener('contextmenu',e => {
      if (this.onField(e.target) && !this.blocked()) e.preventDefault()
    },{signal})
    window.addEventListener('keydown',this.keyDown,{signal,capture:true})
    window.addEventListener('keyup',this.keyUp,{signal,capture:true})
    window.addEventListener('blur',() => {this.blurred = true; this.reset()},{signal})
    window.addEventListener('focus',() => {this.blurred = false},{signal})
    window.addEventListener('resize',() => this.reset(),{signal})
    window.addEventListener('milky-rotate',() => this.reset(),{signal})
    watchPage(hidden => {
      this.blurred = hidden
      this.localReader?.reset()
      this.reset()
      root.inert = this.blocked()
    },signal)
    for (const {btn,key} of this.deck.buttons) {
      btn.addEventListener('click',e => {
        if (e.detail === 0 && !this.blocked()) {
          this.press('click',key,e)
          this.release('click')
        }
      },{signal})
    }
    this.update()
  }

  private blocked() {
    // The shop occupies only part of the field. Keep the exposed controls
    // usable, including fresh holds after releasing a thumb to make a trade.
    return this.blurred || rotating() || document.hidden || (this.bridge.blocked() && !this.bridge.shopOpen()) ||
      this.bridge.me().hp <= 0 || this.bridge.frame().winner !== null
  }

  private onField(target:EventTarget|null) {
    return target instanceof Element && (target === this.host || target.contains(this.host) ||
      (target instanceof HTMLCanvasElement && target.clientWidth >= this.host.clientWidth * .8) || target === this.deck.field)
  }

  private rightClick = (e:PointerEvent) => {
    if (e.button !== 2 || !this.onField(e.target) || this.blocked()) return
    e.preventDefault()
    this.pad = false
    if (this.cast || this.signalTap) { this.clearCast(true); return }
    const p = this.bridge.world(e.clientX,e.clientY)
    const me = this.bridge.me(), frame = this.bridge.frame()
    let closest = Infinity, target:number | undefined
    for (const unit of frame.units) {
      if (!canTarget(me,unit,frame.time)) continue
      const top = this.bridge.screen(unit,1)
      const d = Math.min(dist(unit,p) / (unit.r + .45),Math.hypot(e.clientX-top.x,e.clientY-top.y) / 18)
      if (d <= 1 && d < closest) { closest = d; target = unit.id }
    }
    if (target) this.attackKey = 'attack'
    else if (p.x !== me.x || p.z !== me.z) this.bridge.tip?.('move')
    this.bridge.send(target ? {action:{type:'attack',target}} : {go:p})
    this.destination = true
    this.movement = zero
  }

  private down = (e:PointerEvent) => {
    if (e.button !== 0 || this.blocked()) return
    const control = combatTarget(e.target)
    if (!control) return
    e.preventDefault()
    this.pad = false
    const id = e.pointerId
    if (control === this.deck.field) {
      if (this.joystick) return
      this.showStick(null)
      const stick = this.deck.stick
      const {center, visual, radius} = stickOrigin(prefs.joystickMode,point(e),
        stick.getBoundingClientRect(),this.deck.travel.getBoundingClientRect())
      this.joystick = {id,center,radius}
      if (prefs.joystickMode === 'floating') {
        const rect = control.getBoundingClientRect()
        stick.style.left = visual.x - rect.left + 'px'
        stick.style.top = visual.y - rect.top + 'px'
      }
      stick.classList.add('mc-drag')
      this.steer(this.joystick,e)
    } else this.press(id,control.dataset.command as Key,e,control)
    control.setPointerCapture(id)
    this.captures.set(id,control)
  }

  private steer(j:Joystick,e:PointerEvent) {
    const x = e.clientX-j.center.x, y = e.clientY-j.center.y
    const length = Math.hypot(x,y)
    const scale = Math.min(1,j.radius / (length || 1))
    j.offset = length > 5 ? {x,y} : undefined
    this.deck.stick.style.setProperty('--mc-x',x*scale+'px')
    this.deck.stick.style.setProperty('--mc-y',y*scale+'px')
    this.move()
  }

  private trackSignal(e:PointerEvent) {
    const tap = this.signalTap
    if (!tap || tap.source !== e.pointerId) return
    // Match minimap taps. Returning to the button after a drag never re-arms it.
    if (Math.hypot(e.clientX-tap.start.x,e.clientY-tap.start.y) > 7) this.signalTap = undefined
    else if (e.type === 'pointerup' && e.timeStamp - tap.time <= 250 && !this.blocked())
      this.callCooldown(tap.id)
  }

  private drag = (e:PointerEvent) => {
    if (!this.cast && !this.joystick && !this.signalTap) return
    if (this.blocked()) { this.reset(); return }
    this.trackSignal(e)
    const j = this.joystick
    if (j && j.id === e.pointerId) this.steer(j,e)
    const cast = this.cast
    if (cast && (cast.source === e.pointerId ||
        (e.pointerType === 'mouse' && typeof cast.source === 'string' && cast.source.startsWith('Key')))) {
      cast.point = point(e)
      this.preview(cast)
    }
  }

  private up = (e:PointerEvent) => {
    if (!this.captures.has(e.pointerId)) return
    this.trackSignal(e)
    if (this.cast?.source === e.pointerId) this.cast.point = point(e)
    this.endPointer(e.pointerId,false)
  }
  private cancelPointer = (e:PointerEvent) => this.endPointer(e.pointerId,true)

  private endPointer(id:number, cancel:boolean) {
    const el = this.captures.get(id)
    if (!el) return
    this.captures.delete(id)
    if (this.signalTap?.source === id) this.signalTap = undefined
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
    if (this.joystick?.id === id) {
      this.joystick = undefined
      this.deck.stick.removeAttribute('style')
      this.deck.stick.classList.remove('mc-drag')
      if (!this.blocked()) this.move()
      else if(this.movement!==zero) {
        this.bridge.send({move:zero})
        this.movement=zero
      }
    }
    this.release(id,cancel)
  }

  private move() {
    const dx = Number(this.held.has('KeyD')) - Number(this.held.has('KeyA'))
    const dy = Number(this.held.has('KeyS')) - Number(this.held.has('KeyW'))
    const axis = this.joystick ? this.joystick.offset : dx || dy ? {x:dx,y:dy} : this.padLeft
    const move = axis ? this.bridge.vector(axis.x,axis.y) : zero
    // Local prediction needs every turn. OnlineSession handles wire pacing.
    if (move.x === this.movement.x && move.z === this.movement.z) return
    if (!this.movement.x && !this.movement.z) this.bridge.tip?.('move')
    this.bridge.send({move})
    this.movement = move
    this.destination = false
  }

  private callCooldown(id:CooldownSignal) {
    if (this.bridge.ping) this.bridge.ping({id})
    else this.bridge.send({signal:{id}})
  }

  private press(source:Source,key:Key,event?:MouseEvent,button?:HTMLElement) {
    if (!this.actions.includes(key)) return
    const me = this.bridge.me(), now = this.bridge.frame().time
    if (key === 'attack' || key === 'last' || key === 'push') {
      if (unavailable(key,me,now)) return
      this.attacks.set(source,key)
      this.attack(key)
      return
    }
    const cd = cooldown(key,me,now)
    if (key === 'recall') {
      if (cd <= 0 && !unavailable(key,me,now)) this.bridge.send({action:{type:key}})
      return
    }
    // Decide the gesture at press time. A changing cooldown must never turn
    // a status tap into a cast, or a released aim into a team signal.
    const intent = castIntent(key,cd,!!event && this.bridge.online,event?.altKey || event?.shiftKey)
    if (!intent) return
    if (intent !== 'cast') {
      if (typeof source === 'number' && event)
        this.signalTap ??= {source,start:point(event),time:event.timeStamp,id:intent}
      else this.callCooldown(intent)
      return
    }
    if (key === 'heal' || key === 'active') {
      if (key !== 'active' || activeItem(me)) this.bridge.send({action:{type:key}})
      return
    }
    if (this.cast) return
    let shape:Shape
    if (key === 'spell') {
      shape = me.spell === 'flash' ? {aim:'dash',range:5,radius:.45} :
        me.spell === 'smite' ? {aim:'lock',range:5,radius:0} : {aim:'self',range:0,radius:0}
    } else {
      const skill = heroes[me.hero!].skills[slots[key]]
      if (me.mp < skill.cost) return
      shape = skill
      this.bridge.tip?.('aim')
    }
    const start = button && event ? point(event) : undefined
    const cast:Cast = {key,source,shape,start,distance:0}
    this.cast = cast
    if (typeof source === 'string' && source.startsWith('pad')) this.deck.cancel.hidden = false
    if (start) {
      this.deck.cancel.hidden = false
      if (button && prefs.aimCancelMode === 'distance') {
        const limit = cast.limit = dragLimit(button.getBoundingClientRect())
        const root = this.deck.root.getBoundingClientRect()
        cast.distance = limit.reach
        const ring = this.deck.limit
        ring.style.left = limit.center.x - root.left + 'px'
        ring.style.top = limit.center.y - root.top + 'px'
        ring.style.width = ring.style.height = 2 * limit.radius + 'px'
        ring.hidden = false
        this.deck.cancel.classList.add('mc-distance')
      } else {
        cast.cancel = this.deck.cancel.getBoundingClientRect()
        cast.distance = cast.cancel.width * 1.65
      }
    }
    this.preview(cast)
  }

  private attack(type:AttackKey) {
    const frame = this.bridge.frame(), now = frame.time, me = this.bridge.me()
    if (!unavailable(type,me,now)) {
      this.attackKey = type // All three targeting buttons produce an attack cue.
      const target = type === 'attack' && attackHero(me,frame,prefs.targetPriority)
      this.bridge.send({action:target ? {type,target:target.id} : {type}})
    }
    this.nextAttack = now + .15
  }

  private preview(cast:Cast) {
    const {shape,start,point:p,cancel,source} = cast
    const me = this.bridge.me()
    const over = !!p && (cast.limit ? outsideLimit(cast.limit,p) :
      !!cancel && Math.hypot(p.x - cancel.left - cancel.width/2,p.y - cancel.top - cancel.height/2) <= cancel.width*.58)
    this.deck.cancel.classList.toggle('mc-over',over)
    const axis = start && p ? throwVector(start,p,cast.distance,innerWidth,innerHeight) :
      typeof source === 'string' && source.startsWith('pad') ? this.padRight ?? this.padLeft : null
    const manual = axis ? add(me,this.bridge.vector(axis.x,axis.y),shape.range*Math.hypot(axis.x,axis.y)) :
      !start && p ? this.bridge.world(p.x,p.y) : undefined
    const aim = project(me,this.bridge.frame(),shape,manual,cast.key,prefs.targetPriority)
    this.bridge.aim({...aim,cancel:over})
    return over ? null : aim
  }

  private clearCast(intentional=false) {
    if (intentional) {
      this.signalTap = undefined
      const queued = this.bridge.queued
      if (this.cast || queued) this.bridge.sound('cancelAim')
      if (queued) {
        this.bridge.send({action:{type:'stop'}})
        this.destination = false
        // Stop also clears steering. Restore a thumb or key still held down.
        if (this.movement.x || this.movement.z) this.bridge.send({move:this.movement})
      }
    }
    if (!this.cast) return
    this.cast = undefined
    this.deck.cancel.hidden = true
    this.deck.cancel.classList.remove('mc-distance','mc-over')
    this.deck.limit.hidden = true
    this.bridge.aim(null)
  }

  private release(source:Source,cancel=false) {
    this.attacks.delete(source)
    const cast = this.cast
    if (cast?.source !== source) return
    const aim = !cancel && !this.blocked() && this.preview(cast)
    this.clearCast(aim === null)
    if (!aim) return
    const action:Action = cast.key === 'spell' ? {type:'spell'} : {type:'skill',slot:slots[cast.key]}
    if (aim.kind !== 'self') action.aim = aim.center
    if (aim.target) action.target = aim.target
    this.bridge.send({action})
  }

  private keyDown = (e:KeyboardEvent) => {
    if (e.defaultPrevented || this.blocked() || e.isComposing ||
      (e.target instanceof Element && e.target.closest('input,textarea,[role=combobox],[role=slider],[role=switch],[contenteditable]'))) return
    if (e.code === 'Escape' && (this.cast || this.signalTap || (this.bridge.queued && !this.bridge.blocked()))) {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) this.clearCast(true)
      return
    }
    const altW = e.code === 'KeyW' && e.getModifierState(this.host.dataset.skillModifier || 'Shift')
    if (!altW && (e.ctrlKey || e.altKey || e.metaKey)) return
    const key = altW ? 'e' : this.actions.find(k => keys[k] === e.code)
    if (!key && !directions.includes(e.code)) return
    if (e.code === 'Space' && e.target instanceof Element && e.target.closest('button,a')) return
    e.preventDefault()
    if (e.repeat) return
    this.pad = false
    // D doubles as strafe and summon. Defer a solitary tap briefly, chords move immediately.
    if (e.code === 'KeyD' && e.shiftKey) this.press(e.code,'spell')
    else if (e.code === 'KeyD' && !this.held.size && this.bridge.me().spellCd <= COOLDOWN_WINDOW) {
      this.dPressedAt = performance.now()
    } else if (key && e.code !== 'KeyD') this.press(e.code,key)
    else {
      this.flushD()
      this.held.add(e.code)
      this.move()
    }
  }

  private flushD() {
    if (this.dPressedAt === undefined) return
    this.dPressedAt = undefined
    this.held.add('KeyD')
  }

  private keyUp = (e:KeyboardEvent) => {
    if (this.blocked()) { this.reset(); return }
    if (e.code === 'KeyD' && this.dPressedAt !== undefined) {
      if (performance.now() - this.dPressedAt < strafeDelay) this.press('KeyD','spell')
      this.dPressedAt = undefined
    }
    if (this.held.delete(e.code)) this.move()
    this.release(e.code)
  }

  // Stick travel is 33% of the base and the knob is 40% of it. Relative
  // offsets follow a resize without forcing layout during a frame.
  private showStick(axis:Point|null) {
    if (this.joystick) {
      this.drawnStick = undefined
      return
    }
    if (!axis && !this.drawnStick) return
    if (axis && this.drawnStick?.x === axis.x && this.drawnStick.y === axis.y) return
    this.drawnStick = axis ?? undefined
    const stick = this.deck.stick
    stick.classList.toggle('mc-drag',!!axis)
    stick.style.setProperty('--mc-x',((axis?.x ?? 0)*82.5)+'%')
    stick.style.setProperty('--mc-y',((axis?.y ?? 0)*82.5)+'%')
  }

  private pollPad(frame:PadFrame|null, menu:boolean|'draft') {
    const changed = this.padIdentity !== frame?.identity
    if (changed || menu === true) {
      for (const i of this.padHeld) this.release('pad'+i,true)
      this.padHeld.clear()
      this.padLeft = this.padRight = null
      this.showStick(null)
      this.padIdentity = frame?.identity
      this.pad = frame?.layout ?? false
      this.waitNeutral = menu === true
    }
    if (!frame || menu === true) return
    const {left,right,combat:pressed,layout} = frame
    if (this.waitNeutral) {
      this.waitNeutral = !!(left || right || frame.held.size)
      return
    }
    this.padLeft = left
    this.padRight = right
    this.showStick(left)
    if (left || right || frame.held.size) this.pad = layout
    const cancelling = (menu !== 'draft' && pressed.has(1)) || (single(layout) && !!this.cast && frame.triggered.has(13))
    if (cancelling && (this.cast || frame.triggered.has(1))) this.clearCast(true)
    for (const i of this.padHeld) if (!pressed.has(i)) this.release('pad'+i)
    for (const i of frame.triggered) {
      // A visible ARAM hand owns confirm, fold and the horizontal D-pad.
      // Do not replay those edges as attacks or active items on dismissal.
      if (menu === 'draft' && (i === 0 || i === 1 || i === 14 || i === 15)) continue
      const key = padButtons[i]
      if (!this.padHeld.has(i) && key && key !== 'cancel' && !cancelling) this.press('pad'+i,key)
    }
    this.padHeld = pressed
  }

  private reset() {
    this.held.clear()
    this.attacks.clear()
    this.dPressedAt = undefined
    this.padLeft = this.padRight = null
    this.padHeld.clear()
    this.showStick(null)
    this.waitNeutral = true
    this.clearCast()
    for (const id of this.captures.keys()) this.endPointer(id,true)
    if (this.movement !== zero || this.destination) this.bridge.send({move:zero})
    this.movement = zero
    this.destination = false
  }

  update(pad:PadFrame|null=this.localReader?.read(gamepads(),performance.now(),prefs) ?? null, menu:boolean|'draft'=false) {
    const data = this.host.dataset
    if (data.controlScale !== prefs.controlScale || data.joystickMode !== prefs.joystickMode ||
        data.aimCancelMode !== prefs.aimCancelMode) {
      if (this.captures.size) this.reset()
      data.controlScale = prefs.controlScale
      data.joystickMode = prefs.joystickMode
      data.aimCancelMode = prefs.aimCancelMode
    }
    if (data.targetPriority !== prefs.targetPriority) data.targetPriority = prefs.targetPriority
    const now = this.bridge.frame().time
    const blocked = this.blocked()
    if (this.deck.root.inert !== blocked) this.deck.root.inert = blocked
    if (blocked) {
      this.reset()
      // Keep prompts in sync through a respawn, without reading actions.
      if (this.padIdentity !== pad?.identity) {
        this.padIdentity = pad?.identity
        this.pad = pad?.layout ?? false
      }
    }
    else {
      this.pollPad(pad,menu)
      if (this.dPressedAt !== undefined && performance.now() - this.dPressedAt >= strafeDelay) this.flushD()
      this.move()
      if (this.cast) this.preview(this.cast)
      if (this.attacks.size && now >= this.nextAttack) this.attack([...this.attacks.values()].at(-1)!)
    }
    const pressed = new Set<Key>(this.attacks.values())
    if (this.cast) pressed.add(this.cast.key)
    // A tap can start and finish between paints. Keep the button lit briefly
    // without extending the input itself or changing the cooldown.
    const cues = this.bridge.feedback?.cues
    if (!blocked && cues) for (const {age,event} of cues) {
      if (age >= .12) continue
      if (event.type === 'attack') pressed.add(this.attackKey)
      else if (event.type === 'cast' && event.slot !== undefined) pressed.add(skillKeys[event.slot])
      else if (event.type === 'spell') pressed.add(event.tag === 'restore' ? 'heal' : 'spell')
      else if (event.type === 'recall') pressed.add('recall')
      else if (event.type === 'effect' && event.tag?.startsWith('item-')) pressed.add('active')
    }
    const queued = this.bridge.queued
    const waiting = queued?.type === 'skill' && queued.slot !== undefined ? skillKeys[queued.slot] :
      queued?.type === 'spell' || queued?.type === 'active' || queued?.type === 'heal' ? queued.type : undefined
    this.deck.draw(this.bridge.me(),now,this.bridge.lang,this.pad,pressed,waiting)
  }

  dispose() {
    this.events.abort()
    this.reset()
    this.deck.root.remove()
    const data = this.host.dataset
    delete data.controlScale
    delete data.joystickMode
    delete data.aimCancelMode
    delete data.targetPriority
  }
}
