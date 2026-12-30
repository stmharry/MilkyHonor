import { advanceCareer, claimMission, freshCareer, isCareer, rollCareer } from '../career.ts'
import type { Career, CareerResult, MissionId } from '../career.ts'

export const guestCareerKey = 'honor-of-milky.guest-career.v1'

/** Independent of Save, cloud merges, and both signed reward queues. */
export class GuestCareer {
  private value: Career
  private memory = false

  constructor(now: number) {
    this.value = freshCareer(now)
    this.refresh(now)
  }

  get current() {
    return this.value
  }

  refresh(now: number) {
    if (!this.memory) {
      try {
        const raw = localStorage.getItem(guestCareerKey)
        if (raw) {
          const saved: unknown = JSON.parse(raw)
          if (isCareer(saved)) this.value = saved
          else this.memory = true
        }
      } catch {
        // Keep the preview available without overwriting an unreadable save.
        this.memory = true
      }
    }
    if (rollCareer(this.value, now)) this.write()
  }

  private write() {
    if (this.memory) return
    try {
      localStorage.setItem(guestCareerKey, JSON.stringify(this.value))
    } catch {
      this.memory = true
    }
  }

  finish(result: CareerResult, now: number) {
    this.refresh(now)
    const gain = advanceCareer(this.value, result, now)
    this.write()
    return gain
  }

  claim(day: number, id: MissionId, now: number) {
    this.refresh(now)
    const coins = claimMission(this.value, day, id, now)
    if (coins) this.write()
    return coins
  }
}
