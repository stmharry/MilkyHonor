import { fishBudgetSettings, loadFishConfig, type FishConfig } from './env.ts'
import { FishBudget } from './fish-budget.ts'
import { FishAudio as SharedFishAudio } from './fish-core.ts'
import { connectFish, FishSessions, type ConnectFish } from './fish-live.ts'

export { FishResponseError, readFishAudio } from './fish-core.ts'

const processBudget = new FishBudget(fishBudgetSettings())

export class FishAudio extends SharedFishAudio {
  constructor(
    config: FishConfig,
    send: typeof fetch = fetch,
    timeout = 3800,
    budget = processBudget,
    // A test that injects only HTTP must never dial the live service.
    connect: ConnectFish | undefined = send === fetch ? connectFish : undefined,
  ) {
    super(config, send, timeout, budget, connect, new FishSessions())
  }

  static configured() {
    const config = loadFishConfig()
    return config && new FishAudio(config)
  }
}
