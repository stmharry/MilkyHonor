// Do this in the entry chunk, before the update checker, routing or gallery
// downloads. Keep transient grants out of history, logging and copied links.
export function takeAuthReturn(page: Pick<Location, 'hash' | 'pathname' | 'search'>, navigation: History) {
  if (!page.hash.startsWith('#auth=')) return
  const value = page.hash.slice(6)
  navigation.replaceState(navigation.state, '', page.pathname + page.search)
  return value === 'done' || /^[\w-]{43}$/.test(value) ? value : 'failed'
}
