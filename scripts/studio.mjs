import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { browser } from './browser.mjs'
const out = resolve(process.env.SHOTS || 'test-results/studio')
const portraits = process.argv.includes('--portraits')
const chosen = process.argv.slice(2).filter((x) => !x.startsWith('--'))
const bundle = await build({
  entryPoints: ['scripts/studio-scene.ts'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  write: false,
})
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 1600, height: 640 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const ids = await page.evaluate(() => window.family.ids)
  mkdirSync(out, { recursive: true })
  if (portraits) mkdirSync('public/portraits', { recursive: true })
  const save = (file, data) => writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'))
  for (const id of ids) {
    if (chosen.length && !chosen.includes(id)) continue
    const { plate, face } = await page.evaluate((id) => window.family.plate(id), id)
    save(join(out, id + '.png'), plate)
    if (id === 'soy' || id === 'mai') save(join(out, id + '-fittings.png'), await page.evaluate((id) => window.family.fittings(id), id))
    if (id === 'little' || id === 'mai') save(join(out, id + '-dyes.png'), await page.evaluate((id) => window.family.dyes(id), id))
    if (portraits) save('public/portraits/' + id + '.webp', face)
  }
  if (!chosen.length) save(join(out, 'lineup.png'), await page.evaluate(() => window.family.lineup()))
  if (errors.length) throw new Error(errors.join('\n'))
  console.log('WebGL2 studio plates saved at', out)
} finally {
  await b.close()
}
