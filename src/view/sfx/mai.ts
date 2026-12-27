import type { HeroId } from '../../sim/types.ts'
import type { heroes } from '../sound-routes.ts'

// Each bite and spray follows its own visible pulse. Keep the cast short so
// a cancelled shake leaves no extra hits queued on the audio clock.
export const maiCues = {
  basic: [{ cue: 'snip', rate: 0.92, gain: 0.76, trim: 0.14 }],
  skills: [
    [{ cue: 'bark', rate: 0.89, gain: 0.71, trim: 0.17 }],
    [{ cue: 'puff', rate: 0.78, gain: 0.91, trim: 0.28 }],
    [{ cue: 'pour', rate: 1.32, gain: 0.65, trim: 0.34 }],
  ],
  effects: {
    'mai-cotton': [
      { cue: 'parcel', rate: 1.16, gain: 0.6, trim: 0.19 },
      { cue: 'pop', rate: 1.37, gain: 0.38, delay: 0.05 },
    ],
    // Even at maximum downward jitter the crunch clears the next 150 ms bite.
    'mai-bite': [{ cue: 'shell', rate: 1.21, gain: 0.82, trim: 0.15 }],
    'mai-rip': [
      { cue: 'scratch', rate: 0.81, gain: 0.82, trim: 0.24 },
      { cue: 'squeak', rate: 1.24, gain: 0.67, delay: 0.055, trim: 0.32 },
    ],
    'mai-stink': [
      { cue: 'rush', rate: 0.86, gain: 0.78, delay: 0.06 },
      { cue: 'feather', rate: 1.28, gain: 0.48, delay: 0.135, trim: 0.2 },
    ],
    'mai-spray': [
      { cue: 'tea', rate: 1.36, gain: 0.69, trim: 0.23 },
      { cue: 'feather', rate: 1.11, gain: 0.41, trim: 0.14 },
    ],
    'mai-splash': [
      { cue: 'splash', rate: 0.89, gain: 0.93 },
      { cue: 'plop', rate: 0.92, gain: 0.61, delay: 0.15 },
      { cue: 'plop', rate: 1.42, gain: 0.46, delay: 0.28 },
    ],
  },
} satisfies (typeof heroes)[HeroId]
