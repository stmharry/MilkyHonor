import type {Frame} from '../src/sim/types.ts'
import type {Change,Delta} from '../src/net/protocol.ts'

// Game.view may retain mutable engine objects. Store primitive comparisons
// and serialized nested fields only, never references into the live world.
class Rows<T extends {id:number}> {
  private last = new Map<number, Record<string,unknown>>()
  update(rows:T[]):Change<T>[] {
    const next = new Map<number,Record<string,unknown>>()
    const changes = rows.map((row):Change<T>=>{
      const old = this.last.get(row.id)
      const fields:Record<string,unknown> = Object.create(null)
      next.set(row.id,fields)
      let patch:Partial<T> | undefined
      for (const key in row) {
        const value = row[key]
        if (value === undefined) continue
        fields[key] = typeof value === 'object' ? JSON.stringify(value) : value
        if (old && fields[key] !== old[key]) {
          patch ??= {}
          patch[key] = value
        }
      }
      if (!old) return row
      // Replace on field deletion (e.g. a redacted roster entry).
      for (const key in old) if (!(key in fields)) return row
      return patch ? [row.id,patch] : row.id
    })
    this.last = next
    return changes
  }
}

// One instance per team. Only feed this the team's filtered view.
export class Snapshots {
  private tick = -1
  private units = new Rows<Frame['units'][number]>()
  private roster = new Rows<Frame['roster'][number]>()
  private walls = new Rows<Frame['walls'][number]>()
  private zones = new Rows<Frame['zones'][number]>()
  private shots = new Rows<Frame['shots'][number]>()
  private events = new Rows<Frame['events'][number]>()

  update(frame:Frame):Delta {
    const base = this.tick
    this.tick = frame.tick
    return {
      ...frame, base,
      units:this.units.update(frame.units), roster:this.roster.update(frame.roster),
      walls:this.walls.update(frame.walls), zones:this.zones.update(frame.zones),
      shots:this.shots.update(frame.shots), events:this.events.update(frame.events),
    }
  }
}
