import { assetHeaders } from './asset-policy.ts'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { opusBuild } from './opus-build.ts'
import { cloudflare } from '@cloudflare/vite-plugin'
import { defineConfig } from 'vite'
import { lobby, room } from './infrastructure.ts'

export default defineConfig(({ mode }) => ({
  publicDir: '../dist',
  define: {
    __REVISION__: JSON.stringify(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()),
    __RELEASE__: JSON.stringify(JSON.parse(readFileSync('../package.json', 'utf8')).version),
  },
  plugins: [
    opusBuild(),
    {
      name: 'honor-asset-headers',
      apply: 'build',
      applyToEnvironment: (environment) => environment.name === 'client',
      generateBundle() {
        const build = JSON.parse(readFileSync('../dist/build.json', 'utf8'))
        this.emitFile({ type: 'asset', fileName: '_headers', source: assetHeaders(build) })
      },
    },
    cloudflare({
      types: { generate: false },
      remoteBindings: false,
      auxiliaryWorkers:
        mode === 'edge' ? [] : [{ config: lobby(mode === 'bootstrap') }, { config: room('a') }, { config: room('b') }],
    }),
  ],
}))
