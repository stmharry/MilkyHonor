const filename = 'honor-of-naiwa.png'

function fileShare(browser: typeof globalThis, blob: Blob) {
  try {
    const nav = browser.navigator
    const { userAgent, platform, maxTouchPoints } = nav
    // iPadOS may advertise a desktop browser even with a trackpad attached.
    const ipad = maxTouchPoints > 1 && (platform === 'MacIntel' || /Macintosh/.test(userAgent))
    const mobile = ipad || /iPhone|iPad|iPod|Android/i.test(userAgent) ||
      (!browser.matchMedia?.('(pointer: fine)').matches &&
        (maxTouchPoints > 0 || browser.matchMedia?.('(pointer: coarse)').matches))
    if (!mobile || typeof nav.share !== 'function' || !browser.File) return
    const files = [new browser.File([blob], filename, { type: 'image/png' })]
    if (nav.canShare?.({ files })) return { nav, files }
  } catch {
    // Restricted browsers can throw even while checking file support.
  }
}

/** Call directly from the tap handler with an already encoded PNG. */
export async function sharePng(
  blob: Blob,
  title: string,
  text: string,
  browser = globalThis,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const native = fileShare(browser, blob)
  if (native) {
    try {
      await native.nav.share({ files: native.files, title, text })
      return 'shared'
    } catch (error) {
      if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return 'cancelled'
    }
  }

  const link = browser.document.createElement('a')
  const url = browser.URL.createObjectURL(blob)
  try {
    link.href = url
    link.download = filename
    browser.document.body.append(link)
    link.click()
    return 'downloaded'
  } finally {
    link.remove()
    // Give the browser time to start reading the blob after the click.
    browser.setTimeout(() => browser.URL.revokeObjectURL(url), 1000)
  }
}
