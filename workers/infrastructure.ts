import { roomCodeLength } from '../server/room-code.ts'
import { capacity } from './capacity.ts'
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
const data = { DB: db, D1_READ_REPLICAS: bindings.text(process.env.D1_READ_REPLICAS === '1' ? '1' : '0') }
export const storage = { ...data, BUCKET: bindings.r2({ name: 'milky-assets' }) }
export const coordinator = bindings.worker({ worker: prefix + 'lobby' })
export const rooms = {
  ROOMS_A: bindings.worker({ worker: prefix + 'rooms-a' }),
  ROOMS_B: bindings.worker({ worker: prefix + 'rooms-b' }),
}
export function lobby(bootstrap = false) {
  const limits = capacity({
    MAX_ROOMS: process.env.MAX_ROOMS,
    MAX_LOBBY_SOCKETS: process.env.MAX_LOBBY_SOCKETS,
    MAX_LIVE_SPEECH: process.env.MAX_LIVE_SPEECH,
  })
  return {
    ...base,
    name: prefix + 'lobby',
    entrypoint: './lobby.ts',
    exports: {
      LobbyDO: exports.durableObject({ storage: 'sqlite' }),
      QueueDO: exports.durableObject({ storage: 'sqlite' }),
      BudgetDO: exports.durableObject({ storage: 'sqlite' }),
    },
    // The first deployment must establish the lobby before either room
    // service exists. The public edge is deployed only after both bind.
    env: {
      ...data,
      ROOM_CODE_LENGTH: bindings.text(String(roomCodeLength(process.env.ROOM_CODE_LENGTH))),
      QUEUE_MODE: bindings.text(process.env.QUEUE_MODE === 'regional' ? 'regional' : 'global'),
      ...(bootstrap ? {} : rooms),
      MAX_ROOMS: bindings.text(String(limits.rooms)),
      MAX_LOBBY_SOCKETS: bindings.text(String(limits.lobbySockets)),
      MAX_LIVE_SPEECH: bindings.text(String(limits.liveSpeech)),
    },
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
