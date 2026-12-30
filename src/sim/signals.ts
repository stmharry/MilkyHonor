import { arenas } from './maps.ts'
import type { Mode, Signal, SignalId, SignalOrder, Team, Unit, Vec, Words } from './types.ts'

export const quickIds: readonly SignalId[] = ['gather', 'retreat', 'tyrant', 'overlord', 'missing']
export const emoteIds: readonly SignalId[] = ['shoes', 'red', 'treat', 'wait', 'nice', 'ult']
export const cooldownIds = ['ultimate', 'summoner', 'enemySpell'] as const satisfies readonly SignalId[]
export type CooldownSignalId = (typeof cooldownIds)[number]
export const isCooldownSignal = (id: unknown): id is CooldownSignalId => cooldownIds.some((key) => key === id)

// Participants localize each key. The feed adds remaining seconds or a roster name.
export const signalWords: Record<SignalId, Words> = {
  gather: ['集合', 'Gather', '集合'],
  retreat: ['撤退', 'Retreat', '撤退'],
  tyrant: ['進攻暴君', 'Attack Tyrant', '进攻暴君'],
  overlord: ['進攻主宰', 'Attack Overlord', '进攻主宰'],
  missing: ['敵人消失', 'Enemy missing', '敌人消失'],
  beacon: ['注意這裡', 'Look here', '注意这里'],
  shoes: ['卡腳塞！沒鞋！', 'Oops, no boots!', '卡脚塞！没鞋！'],
  red: ['別搶我紅', 'My red buff!', '别抢我红'],
  treat: ['愛你蛙！', 'Love you, frog!', '爱你蛙！'],
  wait: ['錯了蛙，別上！', 'Oops, hold up!', '错了蛙，别上！'],
  nice: ['妙哇！', 'Frog yeah!', '妙哇！'],
  ult: ['等我大招！', 'Wait for my ult!', '等我大招！'],
  ultimate: ['大招', 'Ultimate', '大招'],
  summoner: ['召喚師技能', 'Summoner spell', '召唤师技能'],
  enemySpell: ['敵方召喚師技能', 'Enemy summoner spell', '敌方召唤师技能'],
}
export const signalColor: Record<SignalId, string> = {
  gather: '#5ff2d0',
  retreat: '#ff8466',
  tyrant: '#ffc153',
  overlord: '#d3a6ff',
  missing: '#ffe582',
  beacon: '#78deff',
  shoes: '#a5ddff',
  red: '#ff9078',
  treat: '#ffd691',
  wait: '#ffa687',
  nice: '#78f9cc',
  ult: '#e3baff',
  ultimate: '#ffe582',
  summoner: '#5ff2d0',
  enemySpell: '#ff9078',
}

export const isSignalId = (value: unknown): value is SignalId =>
  typeof value === 'string' && Object.hasOwn(signalWords, value)
export const isEmote = (id: SignalId) => emoteIds.includes(id)

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function coordinate(n: unknown): n is number {
  return typeof n === 'number' && n >= 0 && n <= 256
}

export function allowSignal(value: unknown): value is Signal {
  if (!record(value) || !Object.hasOwn(value, 'id') || !isSignalId(value.id)) return false
  if (value.id === 'enemySpell')
    return (
      Object.keys(value).length === 2 &&
      Object.hasOwn(value, 'target') &&
      typeof value.target === 'number' &&
      Number.isInteger(value.target) &&
      value.target > 0 &&
      value.target <= 0x7fffffff
    )
  if (value.id !== 'beacon') return Object.keys(value).length === 1
  const at = value.at
  return (
    Object.keys(value).length === 2 &&
    Object.hasOwn(value, 'at') &&
    record(at) &&
    Object.keys(at).length === 2 &&
    Object.hasOwn(at, 'x') &&
    Object.hasOwn(at, 'z') &&
    coordinate(at.x) &&
    coordinate(at.z)
  )
}

export function signalFits(signal: Signal, mode: Mode) {
  if (signal.id === 'tyrant' || signal.id === 'overlord') return mode === 'classic'
  const a = arenas[mode]
  return (
    signal.id !== 'beacon' ||
    (!!signal.at && signal.at.x >= 0 && signal.at.z >= 0 && signal.at.x <= a.width && signal.at.z <= a.height)
  )
}

// Charge one two-second slot per call. Four slots are available initially.
// The simulation and seat each keep their own budget, across deaths and reconnects.
export class SignalBudget {
  private filledAt = -Infinity
  wait(now: number) {
    return Math.max(0, this.filledAt - 6 - now)
  }
  spend(now: number) {
    if (!Number.isFinite(now) || this.wait(now) > 1e-7) return false
    this.filledAt = Math.max(this.filledAt, now) + 2
    return true
  }
}

type Roster = readonly Pick<Unit, 'id' | 'team'>[]
type SignalMark = Vec | { amount: number } | { target: number }

function resolve(sender: Unit, signal: Signal, mode: Mode, roster: Roster): SignalMark | undefined {
  const { id } = signal
  if (id === 'enemySpell') {
    // A player's claim about a public scoreboard slot, even through fog.
    const target = roster.find((u) => u.id === signal.target && u.team === 1 - sender.team)
    if (target) return { target: target.id }
    return
  }
  if (id === 'ultimate' || id === 'summoner') {
    const cd = id === 'ultimate' ? sender.cd[2] : sender.spellCd
    if (cd === 0) return { amount: 0 }
    // Ignore floating-point drift from repeated 50 ms decrements at both boundaries.
    const remaining = cd - 1e-9
    if (Number.isFinite(remaining) && remaining > 1.5) return { amount: Math.ceil(remaining) }
    return
  }
  if (isEmote(id) && sender.hp <= 0) return
  // Only a beacon can specify arbitrary map coordinates. A boss ping points
  // to the public pit, never to a hidden opponent or the monster's live state.
  const point =
    id === 'beacon'
      ? signal.at
      : id === 'tyrant' || id === 'overlord'
        ? arenas[mode].camps.find((c) => c.kind === id)
        : sender
  if (point) return { x: point.x, z: point.z }
}

export class TeamSignals {
  private budgets = new Map<number, SignalBudget>()
  private orders: Partial<Record<Team, SignalOrder>> = {}

  get(team: Team, time: number) {
    const order = this.orders[team]
    return order && order.until > time ? order : undefined
  }

  send(sender: Unit, signal: Signal, mode: Mode, now: number, roster: Roster = []) {
    if (sender.team === 2 || sender.bot || !allowSignal(signal) || !signalFits(signal, mode)) return
    const mark = resolve(sender, signal, mode, roster)
    if (!mark) return
    const budget = this.budgets.get(sender.id) ?? new SignalBudget()
    if (!budget.spend(now)) return
    this.budgets.set(sender.id, budget)
    const { id } = signal
    if ('x' in mark && (id === 'gather' || id === 'retreat' || id === 'tyrant' || id === 'overlord')) {
      this.orders[sender.team] = { id, source: sender.id, at: mark, until: now + 13 }
    }
    return mark
  }
}
