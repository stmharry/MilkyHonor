import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { fishConfig, type FishConfig } from './voice-config.ts'

export {
  defaultFishModel,
  defaultFishVoice,
  defaultFishCohost,
  fishVoice,
  voiceLabel,
  type FishConfig,
} from './voice-config.ts'

function readEnv(dir: string): NodeJS.ProcessEnv {
  try {
    return parseEnv(readFileSync(join(dir, '.env'), 'utf8'))
  } catch {
    return {}
  }
}

export function speechDirectory(env: NodeJS.ProcessEnv = process.env, home = homedir(), cwd = process.cwd()) {
  const configured = env.TTS_CACHE_DIR ?? readEnv(cwd).TTS_CACHE_DIR ?? readEnv(home).TTS_CACHE_DIR
  if (configured === undefined) return join(home, '.cache', 'milky-honor', 'tts')
  const dir = configured.trim()
  if (!dir || dir === 'off') return
  return dir.startsWith('~/') ? resolve(home, dir.slice(2)) : resolve(cwd, dir)
}

export function fishBudgetSettings(
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
  cwd = process.cwd(),
) {
  const local = readEnv(cwd)
  const user = readEnv(home)
  const read = (key: string) => env[key] ?? local[key] ?? user[key]
  return {
    FISH_BURST_CALLS: read('FISH_BURST_CALLS'),
    FISH_DAILY_CALLS: read('FISH_DAILY_CALLS'),
    FISH_DAILY_CHARS: read('FISH_DAILY_CHARS'),
  }
}

export function loadFishConfig(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
  cwd: string = process.cwd(),
): FishConfig | undefined {
  const local = readEnv(cwd)
  const user = readEnv(home)
  // An explicit empty value masks all lower-priority sources.
  return fishConfig((name) => env[name] ?? local[name] ?? user[name])
}
