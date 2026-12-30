// iOS can resume without a matching hide, blur or focus. Every transition
// invalidates the previous contacts, even if the page already looks visible.
export function watchPage(reset: (hidden: boolean) => void, signal?: AbortSignal) {
  window.addEventListener('pagehide', () => reset(true), { signal })
  window.addEventListener('pageshow', () => reset(false), { signal })
  document.addEventListener('visibilitychange', () => reset(document.hidden), { signal })
}
