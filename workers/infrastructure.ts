import { bindings, exports, type WorkerConfig } from 'cf/config'

export const accountId = 'd2e1417019e0884cb2f611132d348c6f'
export const domain = 'honor-of-naiwa.stmharry.io'
export const stagingDomain = 'cf.honor-of-naiwa.stmharry.io'
export const database = '1be9bde9-a247-4553-90e0-07934d72035f'
export const prefix = 'honor-of-naiwa-'
export const base = {
  compatibilityDate: '2026-12-01',
  compatibilityFlags: ['nodejs_compat'],
  workersDev: false,
  previewUrls: false,
  observability: {
    enabled: true,
    redactQueryString: true,
    logs: { enabled: true, invocationLogs: false },
    traces: { enabled: true, headSamplingRate: 0.05 },
  },
} satisfies Partial<WorkerConfig>
export const db = bindings.d1({ name: 'milky-db', id: database })
export const storage = { DB: db, BUCKET: bindings.r2({ name: 'milky-assets' }) }
export const coordinator = bindings.worker({ worker: prefix + 'lobby' })
export const rooms = {
  ROOMS_A: bindings.worker({ worker: prefix + 'rooms-a' }),
  ROOMS_B: bindings.worker({ worker: prefix + 'rooms-b' }),
}
export function lobby(bootstrap = false) {
  return {
    ...base,
    name: prefix + 'lobby',
    entrypoint: './lobby.ts',
    exports: {
      LobbyDO: exports.durableObject({ storage: 'sqlite' }),
      BudgetDO: exports.durableObject({ storage: 'sqlite' }),
    },
    // The first deployment must establish the lobby before either room
    // service exists. The public edge is deployed only after both bind.
    env: { DB: db, ...(bootstrap ? {} : rooms) },
  }
}
export function room(slot: 'a' | 'b') {
  return {
    ...base,
    name: prefix + 'rooms-' + slot,
    entrypoint: './room.ts',
    exports: { RoomDO: exports.durableObject({ storage: 'sqlite' }) },
    env: { ...storage, SLOT: bindings.text(slot), LOBBY: coordinator },
  }
}
