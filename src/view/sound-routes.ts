// Layer gains and rates multiply the action's distance, pitch and priority mix.
// An empty effect deliberately leaves its launch or landing as the only voice.
import type { HeroId, Spell, SignalId } from '../sim/types.ts'
import { maiCues } from './sfx/mai.ts'
import type { Sample } from './hybrid.ts'

export type Layer = { cue: Sample; rate?: number; gain?: number; trim?: number; delay?: number }
type Layers = readonly Layer[]
type HeroCues = { basic: Layers; skills: [Layers, Layers, Layers]; effects: Record<string, Layers> }
type ItemCues = { channel: 'active' | 'effect' | 'hit' | 'coalesce' | 'no-tag' | 'passive'; layers: Layers }

export const heroes: Record<HeroId, HeroCues> = {
  mai: maiCues,
  frog: {
    basic: [{ cue: 'rush', rate: 1.25 }],
    skills: [
      [{ cue: 'jab', rate: 1.08 }],
      [{ cue: 'rush', rate: 0.8 }],
      [
        { cue: 'whistle', rate: 0.83 },
        { cue: 'charge', rate: 1.19, gain: 0.4, trim: 0.48 },
      ],
    ],
    effects: {
      'frog-ready': [{ cue: 'tick', rate: 1.3, gain: 0.33 }],
      'frog-chin': [{ cue: 'bonk' }],
      'frog-jab': [{ cue: 'jab', rate: 1.16 }],
      'frog-cross': [{ cue: 'bonk', rate: 0.92 }],
      'frog-roll': [],
      'frog-counter': [{ cue: 'crack' }],
      'frog-impact': [{ cue: 'slam' }, { cue: 'bonk', rate: 0.82, gain: 0.42 }],
    },
  },
  powder: {
    basic: [{ cue: 'parcel', rate: 0.76 }],
    skills: [
      [
        { cue: 'rush', rate: 0.86 },
        { cue: 'shot', rate: 0.84, gain: 0.65 },
      ],
      [{ cue: 'clang', rate: 0.71 }],
      [{ cue: 'charge', rate: 0.74 }],
    ],
    effects: {
      'powder-pose': [{ cue: 'lid', rate: 0.7, gain: 0.45 }],
      'powder-lasso': [],
      'powder-grip': [],
      'powder-suplex': [{ cue: 'slam', rate: 0.85 }],
      'powder-slam': [
        { cue: 'slam', rate: 0.74 },
        { cue: 'collapse', rate: 1.42, gain: 0.46, trim: 0.52 },
      ],
    },
  },
  bean: {
    basic: [{ cue: 'boing', rate: 1.38, gain: 0.66, trim: 0.17 }],
    skills: [
      [{ cue: 'boing', rate: 0.78 }],
      [
        { cue: 'ward', rate: 1.2 },
        { cue: 'plop', rate: 0.87, gain: 0.66 },
      ],
      [{ cue: 'whistle', rate: 1.13 }],
    ],
    effects: {
      'bean-roll': [],
      'bean-shell': [],
      'bean-bounce': [{ cue: 'boing', rate: 1.22, gain: 0.83, trim: 0.35 }],
      'bean-wave': [
        { cue: 'bonk', rate: 0.87 },
        { cue: 'splash', rate: 1.14, gain: 0.53 },
      ],
    },
  },
  sigma: {
    basic: [{ cue: 'tick', rate: 0.9 }],
    skills: [
      [
        { cue: 'tick', rate: 1.22 },
        { cue: 'rush', rate: 1.13, gain: 0.58 },
      ],
      [
        { cue: 'scratch', rate: 1.26, gain: 0.82, trim: 0.19 },
        { cue: 'slash', rate: 1.12, gain: 0.53 },
      ],
      [
        { cue: 'tick', rate: 0.73 },
        { cue: 'charge', rate: 0.75, gain: 0.5 },
      ],
    ],
    effects: {
      'sigma-beat': [{ cue: 'clang', rate: 1.3, gain: 0.58 }],
      'sigma-vault': [],
      'sigma-cross': [{ cue: 'bonk', rate: 1.07 }],
      'sigma-step': [],
      'sigma-freeze': [{ cue: 'scratch', rate: 0.82 }],
      'sigma-rewind': [
        { cue: 'scratch', rate: 1.13 },
        { cue: 'ice', rate: 0.84, gain: 0.53 },
      ],
    },
  },
  dog: {
    basic: [{ cue: 'parcel', rate: 1.28 }],
    skills: [
      [{ cue: 'bark', rate: 1.15 }],
      [
        { cue: 'rush', rate: 0.96 },
        { cue: 'bark', rate: 0.9, gain: 0.5 },
      ],
      [
        { cue: 'bark', rate: 0.78 },
        { cue: 'marker', rate: 0.85, gain: 0.5 },
      ],
    ],
    effects: {
      'dog-bite': [{ cue: 'bark', rate: 1.24, gain: 0.52, trim: 0.17 }],
      'dog-scent': [],
      'dog-pounce': [],
      'dog-tear': [{ cue: 'shell', rate: 0.84 }],
      'dog-address': [],
      'dog-deliver': [
        { cue: 'parcel', rate: 0.7 },
        { cue: 'slam', rate: 1.2, gain: 0.55 },
      ],
      'dog-gust': [{ cue: 'rush', rate: 1.33, gain: 0.36, trim: 0.13 }],
    },
  },
  cat: {
    basic: [{ cue: 'slash', rate: 1.34, gain: 0.75, trim: 0.152 }],
    skills: [
      [{ cue: 'slash', rate: 1.07 }],
      [{ cue: 'rush', rate: 1.39 }],
      [{ cue: 'clang', rate: 1.05, gain: 0.63 }],
    ],
    effects: {
      'cat-backstab': [],
      'cat-vault': [],
      'cat-ambush': [{ cue: 'crack', rate: 1.12 }],
      'cat-pounce': [{ cue: 'jab', rate: 0.84 }],
      'cat-shadow': [],
      'cat-snow': [{ cue: 'slash', rate: 1.18, gain: 0.8, trim: 0.176 }],
      'cat-finish': [
        { cue: 'slash', rate: 0.82 },
        { cue: 'clang', rate: 0.94, gain: 0.59 },
      ],
    },
  },
  mouse: {
    basic: [{ cue: 'coins', rate: 1.19, gain: 0.88, trim: 0.15 }],
    skills: [
      [
        { cue: 'coins', rate: 1.11 },
        { cue: 'shot', rate: 1.19, gain: 0.63 },
      ],
      [{ cue: 'scratch', rate: 1.37, gain: 0.84, trim: 0.21 }],
      [{ cue: 'till', rate: 0.86 }],
    ],
    effects: {
      'mouse-dividend': [{ cue: 'coins', rate: 1.32, gain: 0.6, trim: 0.29 }],
      'mouse-coin': [],
      'mouse-wave': [],
      'mouse-coins': [{ cue: 'coins', rate: 0.94, gain: 0.83, trim: 0.385 }],
    },
  },
  rabbit: {
    basic: [{ cue: 'shot', rate: 1.2 }],
    skills: [
      [{ cue: 'boing', rate: 1.31, gain: 0.8, trim: 0.32 }],
      [{ cue: 'parcel', rate: 1.38, gain: 0.74, trim: 0.133 }],
      [
        { cue: 'whistle', rate: 1.33 },
        { cue: 'rush', rate: 1.2, gain: 0.62 },
      ],
    ],
    effects: {
      'rabbit-refill': [{ cue: 'marker', rate: 1.2, gain: 0.55 }],
      'rabbit-parcel': [{ cue: 'parcel', rate: 1.08, gain: 0.55, trim: 0.18 }],
      'rabbit-hop': [],
      'rabbit-relay': [],
    },
  },
  rooster: {
    basic: [{ cue: 'feather', rate: 1.13 }],
    skills: [
      [
        { cue: 'feather', rate: 0.85 },
        { cue: 'shot', rate: 1.09, gain: 0.6 },
      ],
      [
        { cue: 'rush', rate: 0.73 },
        { cue: 'feather', rate: 1.23, gain: 0.58 },
      ],
      [{ cue: 'squeak', rate: 0.81 }],
    ],
    effects: {
      'rooster-down': [{ cue: 'squeak', rate: 1.17, gain: 0.65 }],
      'rooster-feather': [],
      'rooster-cyclone': [],
      'rooster-glide': [],
      'rooster-warning': [],
      'rooster-gust': [
        { cue: 'rush', rate: 0.61 },
        { cue: 'slash', rate: 0.83, gain: 0.56 },
      ],
    },
  },
  fish: {
    basic: [{ cue: 'plop', rate: 1.3 }],
    skills: [
      [
        { cue: 'shot', rate: 0.95 },
        { cue: 'splash', rate: 1.4, gain: 0.53, trim: 0.29 },
      ],
      [{ cue: 'splash', rate: 1.12 }],
      [{ cue: 'splash', rate: 0.8 }],
    ],
    effects: {
      'fish-arrow': [{ cue: 'shot', rate: 1.28, gain: 0.46 }],
      'fish-dive': [],
      'fish-freeze': [{ cue: 'ice', rate: 0.92 }],
    },
  },
  soy: {
    basic: [{ cue: 'boil', rate: 1.2, gain: 0.85, trim: 0.16 }],
    skills: [
      [{ cue: 'lid', rate: 1.25 }],
      [
        { cue: 'sizzle', rate: 1.3, gain: 0.71, trim: 0.3 },
        { cue: 'rush', rate: 0.88, gain: 0.4 },
      ],
      [{ cue: 'boil', rate: 0.84 }],
    ],
    effects: {
      'soy-vial': [],
      'soy-splash': [
        { cue: 'splash', rate: 0.89 },
        { cue: 'shell', rate: 1.21, gain: 0.5 },
      ],
      'soy-slide': [],
    },
  },
  tea: {
    basic: [{ cue: 'lid', rate: 1.33, gain: 0.8, trim: 0.16 }],
    skills: [
      [{ cue: 'lid', rate: 0.97 }],
      [
        { cue: 'tea', rate: 0.94 },
        { cue: 'splash', rate: 1.06, gain: 0.49 },
      ],
      [
        { cue: 'tea', rate: 0.74 },
        { cue: 'charge', rate: 1.06, gain: 0.47 },
      ],
    ],
    effects: {
      'tea-swap': [{ cue: 'whistle', rate: 1.12 }],
      'tea-double': [],
      'tea-wave': [],
      'tea-mirage': [],
      'tea-burst': [
        { cue: 'tea', rate: 1.27 },
        { cue: 'pop', rate: 0.86, gain: 0.65 },
      ],
    },
  },
  little: {
    basic: [{ cue: 'whistle', rate: 1.36, gain: 0.62, trim: 0.11 }],
    skills: [
      [{ cue: 'whistle', rate: 0.74 }],
      [{ cue: 'marker', rate: 1.22, gain: 0.62 }],
      [
        { cue: 'recall', rate: 1.32, gain: 0.84 },
        { cue: 'whistle', rate: 1.11, gain: 0.53 },
      ],
    ],
    effects: { 'little-valley': [], 'little-copy': [], 'little-stomp': [{ cue: 'stomp', rate: 0.85 }] },
  },
  egg: {
    basic: [{ cue: 'shell', rate: 1.22, gain: 0.81, trim: 0.16 }],
    skills: [
      [
        { cue: 'shell', rate: 1.03 },
        { cue: 'ward', rate: 1.16, gain: 0.56 },
      ],
      [
        { cue: 'stomp', rate: 1.18 },
        { cue: 'clang', rate: 0.79, gain: 0.63 },
      ],
      [
        { cue: 'heal', rate: 0.82 },
        { cue: 'lid', rate: 0.82, gain: 0.56 },
      ],
    ],
    effects: {
      'egg-shell': [{ cue: 'shell', rate: 0.89 }],
      'egg-sunrise': [],
      'egg-guard': [],
      'egg-dawn': [],
    },
  },
  veil: {
    basic: [{ cue: 'snip', rate: 1.28, gain: 0.94, trim: 0.13 }],
    skills: [
      [
        { cue: 'snip', rate: 1.19 },
        { cue: 'rush', rate: 1.2, gain: 0.54 },
      ],
      [{ cue: 'tick', rate: 1.54 }],
      [{ cue: 'rush', rate: 1.47, gain: 0.62 }],
    ],
    effects: {
      'veil-tear': [{ cue: 'snip', rate: 0.92, gain: 0.65 }],
      'veil-dart': [],
      'veil-warning': [],
      'veil-whip': [{ cue: 'snip', rate: 0.77 }],
      'veil-fade': [],
      'veil-cross': [{ cue: 'snip', rate: 1.17 }],
      'veil-execute': [
        { cue: 'snip', rate: 0.81 },
        { cue: 'crack', rate: 1.07, gain: 0.58 },
      ],
      'veil-return': [{ cue: 'rush', rate: 1.42, gain: 0.44 }],
    },
  },
  bottle: {
    basic: [{ cue: 'pour', rate: 1.37, gain: 0.86, trim: 0.17 }],
    skills: [
      [{ cue: 'heal', rate: 1.19 }],
      [{ cue: 'pour', rate: 0.87 }],
      [
        { cue: 'heal', rate: 0.96 },
        { cue: 'ward', rate: 1.33, gain: 0.64 },
      ],
    ],
    effects: {
      'bottle-drip': [{ cue: 'plop', rate: 1.15, gain: 0.42 }],
      'bottle-pulse': [],
      'bottle-spill': [],
      'bottle-lanterns': [],
    },
  },
  trickster: {
    basic: [{ cue: 'pop', rate: 1.33, gain: 0.68, trim: 0.125 }],
    skills: [
      [
        { cue: 'lid', rate: 0.77 },
        { cue: 'tick', rate: 0.91, gain: 0.55 },
      ],
      [{ cue: 'puff', rate: 0.92 }],
      [{ cue: 'sizzle', rate: 1.11, gain: 0.77, trim: 0.46 }],
    ],
    effects: {
      'trickster-whiff': [{ cue: 'puff', rate: 1.32, gain: 0.47, trim: 0.16 }],
      'trickster-slip': [],
      'trickster-bloom-tell': [],
      'trickster-pop': [
        { cue: 'pop', rate: 1.08 },
        { cue: 'puff', rate: 1.29, gain: 0.44 },
      ],
      'trickster-bloom': [
        { cue: 'pop', rate: 0.69 },
        { cue: 'slam', rate: 1.32, gain: 0.69 },
      ],
    },
  },
}

export const items: Record<string, ItemCues> = {
  sky: { channel: 'active', layers: [{ cue: 'ward', rate: 0.84 }] },
  sunbow: {
    channel: 'active',
    layers: [
      { cue: 'shot', rate: 1.26 },
      { cue: 'charge', rate: 1.26, gain: 0.5, trim: 0.32 },
    ],
  },
  bloodrage: {
    channel: 'active',
    layers: [
      { cue: 'bonk', rate: 0.79 },
      { cue: 'ward', rate: 0.89, gain: 0.48 },
    ],
  },
  stasis: {
    channel: 'active',
    layers: [
      { cue: 'scratch', rate: 0.74 },
      { cue: 'ice', rate: 1.15, gain: 0.65 },
    ],
  },
  horn: { channel: 'active', layers: [{ cue: 'rally', rate: 0.86 }] },
  bucket: {
    channel: 'active',
    layers: [
      { cue: 'lid', rate: 0.75 },
      { cue: 'ward', rate: 1.13, gain: 0.64 },
    ],
  },
  spring: {
    channel: 'active',
    layers: [
      { cue: 'pour', rate: 1.23, gain: 0.68, trim: 0.42 },
      { cue: 'heal', rate: 1.14, gain: 0.55 },
    ],
  },
  mirror_eye: {
    channel: 'active',
    layers: [
      { cue: 'marker', rate: 0.91 },
      { cue: 'zap', rate: 1.15, gain: 0.43 },
    ],
  },
  volt: { channel: 'effect', layers: [{ cue: 'zap' }] },
  echo: { channel: 'effect', layers: [{ cue: 'ward', rate: 1.21 }] },
  frostspear: { channel: 'effect', layers: [{ cue: 'ice', rate: 1.32, gain: 0.58, trim: 0.23 }] },
  frostgrip: { channel: 'effect', layers: [{ cue: 'ice', rate: 0.83 }] },
  goldblade: { channel: 'effect', layers: [{ cue: 'clang', rate: 1.4, gain: 0.39, trim: 0.145 }] },
  lich: { channel: 'effect', layers: [{ cue: 'zap', rate: 0.77 }] },
  runeblade: { channel: 'effect', layers: [{ cue: 'charge', rate: 1.41, gain: 0.62, trim: 0.24 }] },
  blazing: { channel: 'effect', layers: [{ cue: 'sizzle', rate: 1.16, gain: 0.53, trim: 0.32 }] },
  heart: { channel: 'effect', layers: [{ cue: 'ward', rate: 0.7 }] },
  shadow: { channel: 'effect', layers: [{ cue: 'rush', rate: 1.3, gain: 0.44 }] },
  twilight: { channel: 'effect', layers: [{ cue: 'marker', rate: 0.74, gain: 0.42 }] },
  punish: { channel: 'effect', layers: [{ cue: 'snip', rate: 0.92, gain: 0.48 }] },
  venom: { channel: 'effect', layers: [{ cue: 'boil', rate: 1.17, gain: 0.59, trim: 0.25 }] },
  fiery: { channel: 'effect', layers: [{ cue: 'sizzle', rate: 0.86, gain: 0.57 }] },
  dawnlight: { channel: 'effect', layers: [{ cue: 'lid', rate: 1.13, gain: 0.56 }] },
  preserve: { channel: 'effect', layers: [{ cue: 'scratch', rate: 1.11 }] },
  shell: {
    channel: 'effect',
    layers: [
      { cue: 'shell', rate: 0.81 },
      { cue: 'heal', rate: 1.11, gain: 0.72 },
    ],
  },
  longnight: { channel: 'effect', layers: [{ cue: 'recall', rate: 0.76, gain: 0.49, trim: 0.4 }] },
  glaive: { channel: 'hit', layers: [{ cue: 'slash', rate: 0.89, gain: 0.51, trim: 0.18 }] },
  chin: { channel: 'hit', layers: [{ cue: 'bonk', rate: 1.06, gain: 0.63 }] },
  sour: { channel: 'hit', layers: [{ cue: 'plop', rate: 0.78, gain: 0.38, trim: 0.11 }] },
  mask: { channel: 'hit', layers: [{ cue: 'puff', rate: 0.82, gain: 0.38, trim: 0.13 }] },
  oven: { channel: 'hit', layers: [{ cue: 'sizzle', rate: 0.9, gain: 0.49, trim: 0.32 }] },
  mirror: { channel: 'hit', layers: [{ cue: 'clang', rate: 1.12, gain: 0.54, trim: 0.18 }] },
  drinker: { channel: 'coalesce', layers: [] },
  siphon: { channel: 'coalesce', layers: [] },
  fang: { channel: 'coalesce', layers: [] },
  cauldron: { channel: 'coalesce', layers: [] },
  nectar: { channel: 'coalesce', layers: [] },
  leechplate: { channel: 'coalesce', layers: [] },
  vampblade: { channel: 'coalesce', layers: [] },
  chalice: { channel: 'coalesce', layers: [] },
  ice: { channel: 'effect', layers: [{ cue: 'ice', gain: 0.43, rate: 1.2, trim: 0.19 }] },
  double: { channel: 'no-tag', layers: [] },
  ferment: { channel: 'no-tag', layers: [] },
  foam: { channel: 'no-tag', layers: [] },
  spill: { channel: 'no-tag', layers: [] },
  phoenix: { channel: 'no-tag', layers: [] },
  sprint: { channel: 'no-tag', layers: [] },
  polar: { channel: 'no-tag', layers: [] },
  banner: { channel: 'no-tag', layers: [] },
  knife: { channel: 'passive', layers: [] },
  whisk: { channel: 'passive', layers: [] },
  pearl: { channel: 'passive', layers: [] },
  straw: { channel: 'passive', layers: [] },
  page: { channel: 'passive', layers: [] },
  timer: { channel: 'passive', layers: [] },
  bun: { channel: 'passive', layers: [] },
  lid: { channel: 'passive', layers: [] },
  mitt: { channel: 'passive', layers: [] },
  cleaver: { channel: 'passive', layers: [] },
  mixer: { channel: 'passive', layers: [] },
  drill: { channel: 'passive', layers: [] },
  notes: { channel: 'passive', layers: [] },
  kettle: { channel: 'passive', layers: [] },
  loaf: { channel: 'passive', layers: [] },
  pot: { channel: 'passive', layers: [] },
  cosy: { channel: 'passive', layers: [] },
  flippers: { channel: 'passive', layers: [] },
  grip: { channel: 'passive', layers: [] },
  treads: { channel: 'passive', layers: [] },
  pedals: { channel: 'passive', layers: [] },
  slippers: { channel: 'passive', layers: [] },
  yogurt: { channel: 'passive', layers: [] },
  axe: { channel: 'passive', layers: [] },
  edge: { channel: 'passive', layers: [] },
  refill: { channel: 'passive', layers: [] },
  dawn: { channel: 'passive', layers: [] },
  hammer: { channel: 'passive', layers: [] },
  wardblade: { channel: 'passive', layers: [] },
  tome: { channel: 'passive', layers: [] },
  cap: { channel: 'passive', layers: [] },
  boba: { channel: 'passive', layers: [] },
  void: { channel: 'passive', layers: [] },
  prophecy: { channel: 'passive', layers: [] },
  empty: { channel: 'passive', layers: [] },
  scoop: { channel: 'passive', layers: [] },
  juicer: { channel: 'passive', layers: [] },
  churn: { channel: 'passive', layers: [] },
  bottle: { channel: 'passive', layers: [] },
}

export const spells: Record<Spell | 'restore', Layers> = {
  flash: [{ cue: 'zap', rate: 1.41, gain: 0.82, trim: 0.18 }],
  smite: [{ cue: 'slam', rate: 1.35, gain: 0.91, trim: 0.28 }],
  execute: [{ cue: 'crack', rate: 0.79 }],
  heal: [{ cue: 'heal' }],
  restore: [{ cue: 'pour', rate: 1.22, gain: 0.65, trim: 0.36 }],
  cleanse: [
    { cue: 'ice', rate: 1.21, gain: 0.56 },
    { cue: 'heal', rate: 1.14, gain: 0.57 },
  ],
  weaken: [{ cue: 'ward', rate: 0.66 }],
}

export const signals: Record<SignalId, Sample> = {
  gather: 'gather',
  retreat: 'warning',
  missing: 'warning',
  tyrant: 'rally',
  overlord: 'rally',
  beacon: 'marker',
  shoes: 'emote',
  red: 'emote',
  treat: 'emote',
  wait: 'emote',
  nice: 'emote',
  ult: 'emote',
  ultimate: 'marker',
  summoner: 'marker',
  enemySpell: 'marker',
}
