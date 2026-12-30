// Run after both builds with node --import tsx scripts/binary-match.mjs.
// MOBILE_WEBKIT=1 uses WebKit. Only the browser entry is instrumented.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createGameServer } from '../dist-server/server.mjs'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

assert(!process.env.SITE, 'Binary match checks require the loopback host')
const mobile = process.env.MOBILE_WEBKIT === '1'
const bundle = await build({
  entryPoints: ['scripts/binary-match-fixture.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  write: false,
})

await playTest(
  mobile ? 'binary-match-webkit' : 'binary-match',
  async ({ page, site, game }) => {
    await fixture(page, bundle)
    await page.goto(site)
    await page.waitForFunction(() => typeof window.binaryMatch === 'function')
    // A full room and both TVs use 12 of the host's 16 sockets per IP.
    for (const mode of ['classic', 'aram', 'duel']) {
      const result = await page.evaluate((mode) => window.binaryMatch(mode), mode)
      console.log(mode, result)
    }
    const { skippedFrames, skippedTicks } = game.diagnostics()
    assert.equal(skippedFrames, 0, 'Player snapshots lost to socket backpressure')
    assert.equal(skippedTicks, 0, 'Host missed its simulation deadlines')
  },
  [844, 390],
  mobile,
  createGameServer,
  { skipBoot: true },
)
