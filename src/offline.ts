import { version } from './release.ts'

/** Activate updates at the menu, keeping a running match intact. */
export function offline(ready: (state: 'ready' | 'upgrade') => void) {
  if (!import.meta.env.PROD || !isSecureContext || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  const ask = () => sw.controller?.postMessage('version')
  sw.addEventListener('message', (e) => {
    if (e.data?.type === 'offline' && e.source === sw.controller)
      ready(e.data.version === version ? 'ready' : 'upgrade')
  })
  sw.addEventListener('controllerchange', ask)
  void sw
    .register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((reg) => {
      ask()
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) reg.update().catch(() => {})
      })
      void reg.update().catch(() => {})
    })
    .catch(() => {})
}
