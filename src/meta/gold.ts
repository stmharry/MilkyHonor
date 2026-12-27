import type { Frame } from '../sim/types.ts'
import type { GoldPoint } from '../broadcast/types.ts'

// One trace per local player match. Only use the public scoreboard, including
// opponents hidden by fog. Room snapshots can arrive between rendered frames.
export class GoldTrace {
  readonly points: GoldPoint[] = []
  private next = 0
  private ended = false

  observe(frame: Frame) {
    if (this.ended || (frame.time < this.next && frame.winner === null)) return
    const time = frame.time
    const last = this.points.at(-1)
    if (last && time < last.time) return
    let blue = 0
    let red = 0
    for (const unit of frame.roster) {
      if (unit.team === 0) blue += Math.round(unit.score.earned)
      else if (unit.team === 1) red += Math.round(unit.score.earned)
    }
    if (last?.time === time) this.points.pop()
    this.points.push({ time, blue, red })
    this.next = (Math.floor(time / 5) + 1) * 5
    this.ended = frame.winner !== null
  }
}
