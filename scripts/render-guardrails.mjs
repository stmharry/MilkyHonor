// Use the same production build and independent browser contexts for every case.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

assert(!process.env.DIST && !process.env.SITE && !process.env.ROOM_SERVER, 'Use a local build')
const engine = process.env.MOBILE_WEBKIT === '1' ? 'webkit' : 'chromium'
const out = process.env.SHOTS || join('test-results/render-guardrails', engine)

function check(label, script, settings = {}) {
  console.log('Checking', label, 'in', engine)
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/' + script + '.mjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      MILKY_HISTORY: 'off',
      REPORT_ONLY: '0',
      SHOTS: join(out, label),
      ...settings,
    },
  })
}

check('home', 'carousel-shaders')
check('looks', 'coat-wardrobe', { RENDER_GUARDRAILS: '1' })
for (const map of ['classic', 'aram']) check(map, 'aram-shaders', { MAP: map })
check('panels', 'pause-settings', { LANGS: 'en', VIEWS: '844x390,568x320' })
check('desktop', 'map-review', {
  MAPS: 'classic', QUALITY: 'battery', TOUR: 'base', VIEWS: 'fullhd', DPR: '1',
  SPAN: '0', MOMENTS: '0', VISTAS: '0', STRESS: '0', MAX_DRAWS: '0',
})
check('tiers', 'profile-browser', { TRANSITIONS: '1', DPR: '3', MAP: '' })
console.log('Passed render guardrails in', engine, 'with results in', out)
