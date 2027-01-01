export interface CapacityEnv {
  MAX_ROOMS?: string
  MAX_LOBBY_SOCKETS?: string
  MAX_LIVE_SPEECH?: string
}

function limit(value: unknown, fallback: number, maximum: number) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,3}$/.test(value)) return fallback
  const n = Number(value)
  return n <= maximum ? n : fallback
}

export function capacity(env: CapacityEnv) {
  return {
    rooms: limit(env.MAX_ROOMS, 64, 4096),
    lobbySockets: limit(env.MAX_LOBBY_SOCKETS, 256, 8192),
    liveSpeech: limit(env.MAX_LIVE_SPEECH, 32, 1024),
  }
}
