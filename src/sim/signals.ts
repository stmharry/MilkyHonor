import { arenas } from './maps.ts'
import type { Mode, Signal, SignalId, SignalOrder, Team, Unit, Vec, Words } from './types.ts'

export const quickIds: readonly SignalId[] = ['gather', 'retreat', 'tyrant', 'overlord', 'missing']
export const emoteIds: readonly SignalId[] = ['shoes', 'red', 'treat', 'wait', 'nice', 'ult']

// The packet contains only the key. Participants see it in their own language.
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
  nice: ['妙哇！', 'Frogtastic!', '妙哇！'],
  ult: ['等我大招！', 'Wait for my ult!', '等我大招！'],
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

export class TeamSignals {
  private budgets = new Map<number, SignalBudget>()
  private orders: Partial<Record<Team, SignalOrder>> = {}

  get(team: Team, time: number) {
    const order = this.orders[team]
    return order && order.until > time ? order : undefined
  }

  send(sender: Unit, signal: Signal, mode: Mode, now: number): Vec | undefined {
    if (sender.team === 2 || sender.bot || !allowSignal(signal) || !signalFits(signal, mode)) return
    const { id } = signal
    if (isEmote(id) && sender.hp <= 0) return
    // Only a beacon can specify arbitrary map coordinates. A boss ping points
    // to the public pit, never to a hidden opponent or the monster's live state.
    const point =
      id === 'beacon'
        ? signal.at
        : id === 'tyrant' || id === 'overlord'
          ? arenas[mode].camps.find((c) => c.kind === id)
          : sender
    if (!point) return
    const budget = this.budgets.get(sender.id) ?? new SignalBudget()
    if (!budget.spend(now)) return
    this.budgets.set(sender.id, budget)
    const at = { x: point.x, z: point.z }
    if (id === 'gather' || id === 'retreat' || id === 'tyrant' || id === 'overlord') {
      this.orders[sender.team] = { id, source: sender.id, at, until: now + 13 }
    }
    return at
  }
}
