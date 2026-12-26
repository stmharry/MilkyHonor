import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The instrumented esbuild entries bundle dynamic imports into one script.
// Supply their production styles too, including CSS normally loaded by Vite
// on first use of a panel. Production routing has its own unmodified tests.
export async function fixture(page, bundle, adjust = (css) => css) {
  if (process.env.SITE) throw Error('Instrumented fixtures use loopback builds only')
  const root = process.env.DIST || 'dist'
  const { assets } = JSON.parse(readFileSync(join(root, 'build.json')))
  const styles = assets.map((f) => f.path).filter((path) => path.endsWith('.css'))
  const first = styles.find((path) => path.startsWith('assets/index-'))
  assert.ok(first)
  const css = [first, ...styles.filter((path) => path !== first)]
    .map((path) => readFileSync(join(root, path), 'utf8'))
    .join('\n')
  await page.route('**/assets/index-*.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }),
  )
  await page.route('**/' + first, (route) => route.fulfill({ contentType: 'text/css', body: adjust(css) }))
}
