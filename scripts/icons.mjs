import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync } from 'node:fs'
const logo = readFileSync('public/icon.svg', 'utf8')
for (const width of [192, 512])
  writeFileSync(
    'public/app-' + width + '.png',
    new Resvg(logo, { fitTo: { mode: 'width', value: width } }).render().asPng(),
  )
const maskable = logo
  .replace('viewBox="0 0 256 256"', 'viewBox="-45 -45 346 346"')
  .replace('width="256" height="256" rx="46"', 'x="-50" y="-50" width="360" height="360"')
writeFileSync(
  'public/maskable-512.png',
  new Resvg(maskable, { fitTo: { mode: 'width', value: 512 } }).render().asPng(),
)
