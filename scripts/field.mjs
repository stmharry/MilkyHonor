import { build } from 'esbuild'
import { browser } from './browser.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
const out = resolve(process.env.SHOTS || 'test-results/battle')
mkdirSync(out, { recursive: true })
const bundle = await build({
  entryPoints: ['scripts/field-scene.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  write: false,
})
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.setContent(
    '<style>@font-face{font-family:Cloudrise;src:url(data:font/woff2;base64,' +
      readFileSync('public/fonts/Cloudrise.woff2').toString('base64') +
      ')}canvas{position:absolute;inset:0}</style><canvas></canvas>',
  )
  await page.evaluate(() => document.fonts.load('16px Cloudrise'))
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const ids = await page.evaluate(() => window.field.ids)
  const save = (id, data) => writeFileSync(join(out, id + '.png'), Buffer.from(data.split(',')[1], 'base64'))
  for (const id of ids) save(id, await page.evaluate((id) => window.field.hero(id), id))
  save('lineup', await page.evaluate(() => window.field.sheet()))
  for (const [i, id] of ids.entries()) {
    const plate = await page.evaluate(([id, i]) => window.field.action(id, 2, i), [id, i])
    if (plate) save(id + '-ultimate', plate)
  }
  for (const slot of [0, 1]) {
    save('veil-' + slot, await page.evaluate((s) => window.field.action('veil', s, 17 + s), slot))
  }
  save('ultimates', await page.evaluate(() => window.field.spells()))
  save('soy-plays', await page.evaluate(() => window.field.soyPlays()))
  for (const mode of ['duel', 'classic'])
    save(mode, await page.evaluate((mode) => window.field.battle(mode), mode))
  if (errors.length) throw Error(errors.join('\n'))
  console.log('Rendered all gameplay plates and live AI samples in', out)
} finally {
  await b.close()
}
