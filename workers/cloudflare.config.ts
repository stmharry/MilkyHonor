import { workerRoutes } from './asset-policy.ts'
import { bindings, defineConfig } from 'cf/config'
import * as entrypoint from './edge.ts' with { type: 'cf-worker' }
import { accountId, base, coordinator, domain, prefix, rooms, stagingDomain, storage } from './infrastructure.ts'

export default defineConfig(({ mode }) => ({
  accountId,
  worker: {
    ...base,
    name: prefix + 'edge',
    entrypoint,
    domains: [domain, stagingDomain],
    assets: { htmlHandling: 'none', notFoundHandling: 'none', runWorkerFirst: workerRoutes },
    limits: { cpuMs: 120000 },
    env: {
      ...storage,
      ...rooms,
      LOBBY: coordinator,
      ASSETS: bindings.assets(),
      STAGE: bindings.text(mode === 'development' ? 'local' : 'production'),
      TRAFFIC: bindings.rateLimit({ namespace: '22301', simple: { limit: 240, period: 60 } }),
      ADMISSION: bindings.rateLimit({ namespace: '22302', simple: { limit: 60, period: 60 } }),
      SPEECH: bindings.rateLimit({ namespace: '22303', simple: { limit: 72, period: 60 } }),
      // Bound authentication work before D1, with room for a full party on one Wi-Fi.
      API_TRAFFIC: bindings.rateLimit({ namespace: '22401', simple: { limit: 960, period: 60 } }),
      // These secrets are optional. Declaring required bindings would prevent
      // first-time deployment and the unauthenticated local development flow.
    },
  },
}))
