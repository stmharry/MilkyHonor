type InterfaceStyle = 'classic' | 'prestige'
const key = 'milky-honor.ui-style.1'

// The root keeps the active choice even when device storage is unavailable.
export function interfaceStyle(): InterfaceStyle {
  return document.documentElement.dataset.uiStyle === 'prestige' ? 'prestige' : 'classic'
}

function apply(style: InterfaceStyle) {
  const root = document.documentElement
  if (style === 'prestige') root.dataset.uiStyle = style
  else delete root.dataset.uiStyle
}

export function initInterfaceStyle() {
  let style: InterfaceStyle = 'classic'
  try {
    if (localStorage.getItem(key) === 'prestige') style = 'prestige'
  } catch {
    /* A locked browser starts in Classic. */
  }
  apply(style)
}

export function setInterfaceStyle(style: InterfaceStyle) {
  if (style === interfaceStyle()) return
  apply(style)
  try {
    if (style === 'prestige') localStorage.setItem(key, style)
    else localStorage.removeItem(key)
  } catch {
    /* Keep the live selection for this session. */
  }
  window.dispatchEvent(new Event('interface-style-change'))
}
