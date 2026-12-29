// Run npm run item:audit from the repository root. This only reads definitions.
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { finishedHastePrice, unitPrices, priceSheet } from './item-value.ts'

const cwd = process.cwd()
const { version } = JSON.parse(readFileSync('package.json'))
const load = (key) => import(pathToFileURL(resolve(cwd, 'src/sim/' + key + '.ts')).href)
const { items, itemList } = await load('items/catalog')
const { buildPresets } = await load('items/presets')
const { heroes } = await load('heroes')
const { MODES } = await load('types')
const { VAMP_CAP } = await load('items/vamp')

const prices = unitPrices
const round = (n) => Number(n.toFixed(3))
const presets = []
for (const [hero, h] of Object.entries(heroes)) {
  for (const mode of MODES) {
    for (const [idx, { build, name }] of buildPresets(hero, mode).entries()) {
      const gear = build.map((id) => items[id])
      const price = gear.reduce((n, item) => n + item.price, 0)
      const active = gear.filter((i) => i.active).length
      const totals = {}
      for (const i of gear)
        for (const [stat, value] of Object.entries(i.bonus)) totals[stat] = round((totals[stat] ?? 0) + value)
      presets.push({ hero, role: h.role, mode, index: idx, name: name[1], build, price, active, totals })
    }
  }
}
const catalog = priceSheet(itemList).map(
  ({
    id,
    group,
    tier,
    price,
    fee,
    raw,
    efficiency,
    combat,
    ignored,
    losses,
    parts,
    bonus,
    active,
    name,
    desc,
  }) => {
    const occurrences = presets.filter((p) => p.build.includes(id)).length
    return {
      id,
      group,
      tier,
      price,
      fee,
      raw: round(raw),
      eff: round(efficiency * 100),
      combat: round(combat * 100),
      unknown: ignored,
      losses,
      occurrences,
      parts,
      bonus,
      active: !!active,
      name,
      descriptions: desc,
    }
  },
)
const out = resolve(process.env.SHOTS ?? 'test-results/items')
const groups = Object.groupBy(catalog, (x) => x.tier)
const git = existsSync('.git')
  ? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  : undefined
const report = { version, git, prices, finishedHastePrice, VAMP_CAP, catalog, presets }
mkdirSync(out, { recursive: true })
writeFileSync(resolve(out, 'balance.json'), JSON.stringify(report, null, 2) + '\n')
writeFileSync(
  resolve(out, 'gear.tsv'),
  [
    'ID\tname\ttier\tfamily\tprice\tfee\traw%\tcombat%\thaste\tpresets\tunpriced\tlosses\tparts\tdescription',
    ...catalog.map((i) =>
      [
        i.id,
        i.name[0],
        i.tier,
        i.group,
        i.price,
        i.fee,
        i.eff,
        i.combat,
        i.bonus.haste ?? 0,
        i.occurrences,
        Object.keys(i.unknown).join(),
        JSON.stringify(i.losses),
        i.parts.join('+'),
        i.descriptions[1],
      ].join('\t'),
    ),
  ].join('\n') + '\n',
)
const costly = groups.final.toSorted((a, b) => b.eff - a.eff)
console.log(
  'groups',
  Object.entries(groups)
    .map(([k, v]) => k + ' ' + v.length)
    .join(', '),
  'cap',
  VAMP_CAP,
)
console.log(
  'expensive',
  costly
    .slice(0, 11)
    .map((i) => i.id + ':' + i.eff.toFixed(1))
    .join(' '),
)
console.log(
  'discount',
  costly
    .slice(-7)
    .map((i) => i.id + ':' + i.eff.toFixed(1))
    .join(' '),
)
console.log(
  'stat changes on upgrade',
  catalog
    .filter((i) => Object.keys(i.losses).length)
    .map((i) => i.id)
    .join(' '),
)
console.log(
  'fees below 150',
  catalog
    .filter((i) => i.tier === 'final' && i.fee < 150)
    .map((i) => i.id + ':' + i.fee)
    .join(' '),
)
console.log(
  'absent',
  costly
    .filter((i) => !i.occurrences)
    .map((i) => i.id)
    .join(','),
)
const range = (k) => [Math.min(...presets.map((b) => b[k])), Math.max(...presets.map((b) => b[k]))].join('-')
console.log('presets', presets.length, range('price'), 'gold', range('active'), 'actives')
