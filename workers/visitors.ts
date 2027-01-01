import { isIP } from 'node:net'

// Accept our own keys too, since an address may cross more than one Worker.
export function ipKey(raw: string): string {
  const value = raw.trim()
  const address = value.endsWith('/64') ? value.slice(0, -3) : value
  const family = isIP(address)
  if (family === 4 && address === value) return address
  if (family !== 6 || address.includes('%')) return 'local'

  // The URL parser normalizes case, leading zeros and dotted IPv4 tails.
  const ip = new URL(`http://[${address}]`).hostname.slice(1, -1)
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(ip)
  if (mapped) {
    const hi = parseInt(mapped[1], 16)
    const lo = parseInt(mapped[2], 16)
    return [hi >>> 8, hi & 255, lo >>> 8, lo & 255].join('.')
  }

  // Expand :: before masking, since the suffix can include network words.
  const [left, right] = ip.split('::')
  const words = left ? left.split(':') : []
  const tail = right ? right.split(':') : []
  while (words.length + tail.length < 8) words.push('0')
  const prefix = words.concat(tail).slice(0, 4)
  while (prefix.at(-1) === '0') prefix.pop()
  return prefix.join(':') + '::/64'
}

// Country codes also work when request.cf omits the continent. Keep the
// default for the US and Canada in the east unless a western region is known.
const countries = {
  wnam: 'MX',
  enam: 'AG AI AW BB BL BM BQ BS BZ CA CR CU CW DM DO GD GL GP GT HN HT JM KN KY LC MF MQ MS NI PA PM PR SV SX TC TT US VC VG VI',
  weur: 'AD AT AX BE CH DE DK ES FI FO FR GB GG GI IE IM IS IT JE LI LU MC MT NL NO PT SE SJ SM VA',
  eeur: 'AL BA BG BY CZ EE GR HR HU LT LV MD ME MK PL RO RS RU SI SK UA XK',
  apac: 'AF AM AZ BD BN BT CN GE HK ID IN IO JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN',
  oc: 'AS AU CC CK CX FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS',
  sam: 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE',
  afr: 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW',
  me: 'AE BH CY IL IQ IR JO KW LB OM PS QA SA SY TR YE',
}
export type LocationHint = keyof typeof countries

export function isLocationHint(value: unknown): value is LocationHint {
  return typeof value === 'string' && Object.hasOwn(countries, value)
}

const byCountry = new Map<string, LocationHint>()
for (const hint of Object.keys(countries) as LocationHint[])
  for (const code of countries[hint].split(' ')) byCountry.set(code, hint)

const byContinent = new Map<string, LocationHint>([
  ['AF', 'afr'],
  ['AS', 'apac'],
  ['EU', 'weur'],
  ['NA', 'enam'],
  ['OC', 'oc'],
  ['SA', 'sam'],
])
const westernUS = new Set('AK AZ CA CO HI ID MT NM NV OR UT WA WY'.split(' '))
const westernCanada = new Set('AB BC NT SK YT'.split(' '))

export function locationHint(cf?: { continent?: string; country?: string; regionCode?: string }): LocationHint | undefined {
  const country = cf?.country?.toUpperCase() ?? ''
  const region = cf?.regionCode?.toUpperCase() ?? ''
  if (country === 'US' && westernUS.has(region)) return 'wnam'
  if (country === 'CA' && westernCanada.has(region)) return 'wnam'
  return byCountry.get(country) ?? byContinent.get(cf?.continent?.toUpperCase() ?? '')
}

// Break ties alphabetically so changing seat order cannot move a match.
export function majorityHint(hints: readonly (LocationHint | undefined)[]): LocationHint | undefined {
  const counts = new Map<LocationHint, number>()
  let best: LocationHint | undefined
  let max = 0
  for (const hint of hints) {
    if (!isLocationHint(hint)) continue
    const count = (counts.get(hint) ?? 0) + 1
    counts.set(hint, count)
    if (count > max || (count === max && best && hint < best)) {
      best = hint
      max = count
    }
  }
  return best
}
