import type { Bridge } from '../../bridge.ts'
import { tr, tx } from '../../i18n.ts'
import { isSignalId, signalColor, signalWords } from '../../sim/signals.ts'
import type { Frame, GameEvent, SignalId, Unit } from '../../sim/types.ts'
import { icon } from '../icons.ts'
import { spells } from '../words.ts'
import { displayName, portrait } from './markup.ts'

function takenOver(b: Bridge, id: number) {
  const play = b.teamPlay
  return !!play && play.humans.has(id) && play.takeovers.has(id)
}

// Keep the scoreboard's ready marker hidden during cooldown. A second,
// unlit pip occupies the same corner and carries the cooldown label.
export function allyCues(b: Bridge, u: Unit, compact = false) {
  if (u.team !== b.team) return ''
  const ready = tx(b.lang, '大招就緒', 'Ultimate ready', '大招就绪')
  const cooling = tx(b.lang, '大招冷卻中', 'Ultimate on cooldown', '大招冷却中')
  const ai = tx(b.lang, 'AI 接管中', 'AI in control', 'AI 接管中')
  const marker = compact ? '' : ' data-ult-ready'
  return `<em class="mh-ult"${marker} role="img" aria-label="${ready}" title="${ready}"${u.cd[2] <= 0 ? '' : ' hidden'}></em>
    <em class="mh-ult mh-ult-dim" role="img" aria-label="${cooling}" title="${cooling}"></em>
    ${b.teamPlay?.humans.has(u.id) ? `<span class="mh-ai" role="img" aria-label="${ai}" title="${ai}"${takenOver(b, u.id) ? '' : ' hidden'}>AI</span>` : ''}`
}

export function bindAllyCues(root: HTMLElement, b: Bridge) {
  const compact = root.dataset.allyId !== undefined
  const ready = root.querySelector<HTMLElement>(compact ? '.mh-ult' : '[data-ult-ready]')!
  const ai = root.querySelector<HTMLElement>('.mh-ai')
  let lastReady: boolean | undefined, lastTaken: boolean | undefined, lastDead: boolean | undefined
  return (u: Unit) => {
    const lit = u.team === b.team && u.cd[2] <= 0
    const taken = u.team === b.team && takenOver(b, u.id)
    if (lit !== lastReady) {
      lastReady = lit
      ready.hidden = !lit
      if (compact) root.toggleAttribute('data-ult-ready', lit)
    }
    if (taken !== lastTaken) {
      lastTaken = taken
      if (ai) ai.hidden = !taken
      if (compact) root.toggleAttribute('data-ai', taken)
    }
    const dead = u.hp <= 0
    if (compact && lastDead !== dead) {
      lastDead = dead
      root.classList.toggle('mh-dead', dead)
    }
  }
}

export function bindAllies(root: HTMLElement, b: Bridge) {
  const allies = b.frame().roster.filter((u) => u.team === b.team)
  root.innerHTML = allies
    .map(
      (u) =>
        `<div data-ally-id="${Number(u.id)}" role="group" aria-label="${displayName(b, u)}"${u.id === b.id ? ' aria-current="true"' : ''}>
      ${portrait(b, u)}${allyCues(b, u, true)}
    </div>`,
    )
    .join('')
  const updates = new Map(
    allies.map((u) => {
      const node = root.querySelector<HTMLElement>(`[data-ally-id="${Number(u.id)}"]`)!
      return [u.id, bindAllyCues(node, b)]
    }),
  )
  return (f: Frame) => {
    for (const u of f.roster) updates.get(u.id)?.(u)
  }
}

// A report is the player's call. Only the public spell selection and name
// enter the button and the feed, even for a rival currently in sight.
export function enemySpellButton(b: Bridge, u: Unit) {
  if (!b.online || u.team !== 1 - b.team || !u.hero) return ''
  const name = displayName(b, u)
  const spell = tr(b.lang, spells[u.spell])
  const hint = tx(
    b.lang,
    `標記敵方 ${name} 已交${spell}`,
    `Ping enemy ${name} ${spell} down`,
    `标记敌方 ${name} 已交${spell}`,
  )
  return `<button type="button" data-enemy-spell="${Number(u.id)}" aria-label="${hint}" title="${hint}">${icon(u.spell, 28)}</button>`
}

function signalText(b: Bridge, f: Frame, e: GameEvent, id: SignalId, sender: Unit) {
  const l = b.lang
  if (id !== 'ultimate' && id !== 'summoner' && id !== 'enemySpell') return tr(l, signalWords[id])
  const name = `<bdi>${displayName(b, sender)}</bdi>`
  if (id === 'enemySpell') {
    const enemy = f.roster.find((u) => u.id === e.target && u.team === 1 - b.team)
    if (!enemy?.hero) return
    const target = `<bdi>${displayName(b, enemy)}</bdi>`
    const spell = tr(l, spells[enemy.spell])
    return tx(
      l,
      `${name} 示意：敵方 ${target} 已交${spell}`,
      `${name} pinged: Enemy ${target} ${spell} down`,
      `${name} 示意：敌方 ${target} 已交${spell}`,
    )
  }
  const seconds = e.amount
  if (seconds === undefined || !Number.isSafeInteger(seconds) || seconds < 0) return
  const skill = id === 'ultimate' ? tr(l, signalWords[id]) : tr(l, spells[sender.spell])
  return seconds
    ? tx(
        l,
        `${name}：${skill} ${seconds} 秒後就緒`,
        `${name}: ${skill} ready in ${seconds}s`,
        `${name}：${skill} ${seconds} 秒后就绪`,
      )
    : tx(l, `${name}：${skill}就緒`, `${name}: ${skill} ready`, `${name}：${skill}就绪`)
}

export function teamSignal(b: Bridge, f: Frame, e: GameEvent) {
  if (e.team !== b.team || !isSignalId(e.tag)) return
  const sender = f.roster.find((u) => u.id === e.source && u.team === b.team)
  if (!sender) return
  const text = signalText(b, f, e, e.tag, sender)
  if (!text) return
  return `<div role="status" data-team-signal="${e.tag}" style="--side:${signalColor[e.tag]}">${portrait(b, sender)}<strong>${text}</strong></div>`
}
