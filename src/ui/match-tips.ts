import { tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from './icons.ts'
import './match-tips.css'

const steps = ['move', 'aim', 'buy'] as const
type Step = (typeof steps)[number]

export function matchTips(host: HTMLElement, lang: Lang) {
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  let pending: Step[] = []
  let pill: HTMLElement | undefined
  let cancelMode = prefs.aimCancelMode
  let hidden = false
  let disposed = false

  function dismiss() {
    pending.length = 0
    pill?.remove()
    pill = undefined
  }

  function render() {
    const step = pending[0]
    if (!step) return dismiss()
    if (!pill) {
      pill = document.createElement('div')
      pill.hidden = hidden
      pill.innerHTML = `<div role="status" aria-atomic="true"><b></b><span></span></div>
        <button type="button" class="ui-close" data-tip-dismiss aria-label="${t('關閉提示', 'Dismiss tips', '关闭提示')}">${icon('close', 18)}</button>`
      pill.querySelector('button')!.onclick = dismiss
      host.append(pill)
    }
    cancelMode = prefs.aimCancelMode
    pill.dataset.tipStep = step
    pill.querySelector('b')!.textContent = `${steps.indexOf(step) + 1}/${steps.length}`
    const copy = pill.querySelector('span')!
    if (step === 'move') {
      copy.textContent = t('拖曳左下搖桿移動', 'Drag the left stick to move', '拖动左下摇杆移动')
    } else if (step === 'aim') {
      copy.textContent = t('按住技能瞄準', 'Hold a skill to aim', '按住技能瞄准')
      const cancel = document.createElement('small')
      cancel.textContent = cancelMode === 'distance'
        ? t('拉出圈外放手取消', 'Drag outside the ring to cancel', '拖出圈外松手取消')
        : t('拖到右上角 × 放手取消', 'Drag to the red\u00a0× to cancel', '拖到右上角 × 松手取消')
      copy.append(cancel)
    } else {
      copy.textContent = t('點小地圖下方的裝備購買', 'Tap gear below the map to buy', '点小地图下方的装备购买')
    }
  }

  function replay() {
    if (disposed) return
    pending = [...steps]
    render()
  }

  // Claim the first match immediately, even if the player leaves before moving.
  if (!prefs.seenTips) {
    prefs.seenTips = true
    savePrefs()
    replay()
  }

  return {
    action(step: Step) {
      // A player can buy during the opening gate, before movement unlocks.
      const index = pending.indexOf(step)
      if (index === -1) return
      pending.splice(index, 1)
      if (index === 0) render()
    },
    replay,
    update(obscured: boolean) {
      hidden = obscured
      if (!pill) return
      if (pill.hidden !== hidden) pill.hidden = hidden
      if (pending[0] === 'aim' && cancelMode !== prefs.aimCancelMode) render()
    },
    dispose() {
      disposed = true
      dismiss()
    },
  }
}
