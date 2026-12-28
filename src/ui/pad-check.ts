import { tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { faceLabels, glyphs, menuKeys, rawFaceMask, single, type PadLayout } from './control/pad.ts'
import { FaceCalibration, type PadFace } from './control/pad-face.ts'
import type { PadFrame } from './control/pad-driver.ts'
import { promptBox } from './dialog.ts'
import { padGuide, padName } from './pad-guide.ts'

const tr = (tw: string, en: string, cn: string) => tx(prefs.lang, tw, en, cn)
const testLabel = () => tr('測試按鍵', 'Test inputs', '测试按键')
const letters = 'ABXY'

// Use the very same sample as combat, including Joy-Con rotation and
// pairing. The browser IDs stay local and never enter markup or storage.
function labels(layout: PadLayout) {
  const g = glyphs(layout)
  if (single(layout))
    return [
      ...faceLabels(layout),
      'SL',
      'SR',
      layout === 'left' ? 'L' : 'R',
      layout === 'left' ? 'ZL' : 'ZR',
      '',
      layout === 'left' ? '−' : '+',
      g.quickBuy2,
    ]
  return [
    ...faceLabels(layout),
    g.e,
    g.q,
    g.r,
    g.attack.split(' / ')[0],
    g.quickBuy1,
    g.shop,
    g.quickBuy2,
    g.board,
    g.spell,
    g.heal,
    g.recall,
    g.active,
  ]
}

export class PadCheck {
  readonly panel: HTMLDialogElement
  private showing = false
  private identity = ''
  private switcher!: HTMLButtonElement
  private sticks: HTMLElement[] = []
  private caps: HTMLElement[] = []
  private calibration?: FaceCalibration
  private mask = 0
  private change!: () => void
  constructor(pad: PadFrame) {
    this.panel = promptBox(padName(pad.layout, pad.devices[0].id), '', 'pad-guide')
    this.paint(pad)
  }
  private render(pad: PadFrame) {
    this.calibration = undefined
    this.identity = pad.identity
    const title = padName(pad.layout, pad.devices[0].id)
    this.panel.querySelector('h2')!.textContent = title
    this.panel.setAttribute('aria-label', title)
    const body = this.panel.querySelector('section')!
    const g = glyphs(pad.layout)
    const back = tr('按鍵指南', 'Button guide', '按键指南')
    const movement = tr('移動', 'Move', '移动')
    const aim = tr('瞄準', 'Aim', '瞄准')
    const stick = (label: string) =>
      '<div><span class="pad-orbit"><i></i></span><span>' + label + '</span></div>'
    const description = pad.devices
      .map(
        (d) =>
          (d.mapping === 'standard' ? 'Standard' : 'HID') +
          ' · ' +
          d.axes.length +
          ' ' +
          tr('軸', 'axes', '轴') +
          ' / ' +
          d.buttons.length +
          ' ' +
          tr('鍵', 'buttons', '键'),
      )
      .join(' + ')
    const exit = tr('一起按可返回指南。', 'Press together to return to the guide.', '一起按可返回指南。')
    const profile = pad.faceProfile
    const calibrate = tr('校準 ABXY', 'Calibrate ABXY', '校准 ABXY')
    const actions = profile
      ? '<button class="ui-btn--secondary" data-pad-calibrate></button>' +
        '<button class="ui-btn--ghost" data-pad-reset hidden>' +
        tr('重設預設', 'Restore defaults', '恢复默认') +
        '</button>'
      : ''
    body.innerHTML =
      '<div class="pad-check-actions"><button class="ui-btn--secondary" data-pad-check></button>' +
      actions +
      '</div><div data-pad-manual>' +
      padGuide(pad.layout) +
      '</div>' +
      '<div data-pad-lab hidden><div class="pad-learn" hidden>' +
      '<strong data-pad-prompt role="status"></strong><div aria-hidden="true">' +
      [...letters].map((letter) => '<kbd>' + letter + '</kbd>').join('') +
      '</div><span>' +
      tr(
        '每次按一個鍵，放開再按下一個。',
        'Press one button at a time. Release it before the next.',
        '每次按一个键，松开再按下一个。',
      ) +
      '</span></div><div data-pad-monitor><div class="pad-check-live"><div class="pad-axes">' +
      (single(pad.layout) ? stick(movement + ' / ' + aim) : stick(movement) + stick(aim)) +
      '</div><div class="pad-caps">' +
      labels(pad.layout)
        .map((key, i) => (key ? '<kbd data-pad-button="' + i + '">' + key + '</kbd>' : ''))
        .join('') +
      '</div></div><p class="pad-description">' +
      description +
      '</p><p class="pad-note"><kbd>' +
      g.ok +
      '</kbd> + <kbd>' +
      g.back +
      '</kbd> ' +
      exit +
      '</p></div></div>'
    this.sticks = [...body.querySelectorAll<HTMLElement>('.pad-orbit i')]
    this.caps = [...body.querySelectorAll<HTMLElement>('[data-pad-button]')]
    this.switcher = body.querySelector('[data-pad-check]')!
    const start = body.querySelector<HTMLButtonElement>('[data-pad-calibrate]')
    const reset = body.querySelector<HTMLButtonElement>('[data-pad-reset]')
    const learn = body.querySelector<HTMLElement>('.pad-learn')!
    this.change = () => {
      this.switcher.setAttribute('aria-pressed', String(this.showing))
      this.switcher.innerHTML = this.showing ? back : '<kbd>' + g.order + '</kbd> ' + testLabel()
      body.querySelector<HTMLElement>('[data-pad-manual]')!.hidden = this.showing
      body.querySelector<HTMLElement>('[data-pad-lab]')!.hidden = !this.showing
      body.querySelector<HTMLElement>('[data-pad-monitor]')!.hidden = !!this.calibration
      learn.hidden = !this.calibration
      if (start && reset) {
        start.textContent = this.calibration
          ? tr('取消校準', 'Cancel calibration', '取消校准')
          : calibrate
        const saved = prefs.padFace && (!prefs.padFaceProfile || prefs.padFaceProfile === profile)
        reset.hidden = !!this.calibration || !(saved || prefs.swapXY)
      }
      if (this.calibration) {
        const step = this.calibration.step
        learn.querySelector('[data-pad-prompt]')!.textContent =
          tr('請按實體 ', 'Press the physical ', '请按实体 ') + letters[step]
        learn.querySelectorAll('kbd').forEach((cap, i) => {
          cap.classList.toggle('is-done', i < step)
          cap.classList.toggle('is-next', i === step)
        })
      }
      body.scrollTop = 0
    }
    this.switcher.onclick = () => {
      this.calibration = undefined
      this.showing = !this.showing
      this.change()
    }
    if (start && reset) {
      start.onclick = () => {
        this.showing = true
        this.calibration = this.calibration ? undefined : new FaceCalibration(this.mask)
        this.change()
      }
      reset.onclick = () => this.save(pad)
    }
    this.change()
  }
  private save(pad: PadFrame, face?: PadFace) {
    prefs.padFace = face
    prefs.padFaceProfile = face ? pad.faceProfile : undefined
    delete prefs.swapXY
    savePrefs()
    this.calibration = undefined
    this.change()
  }
  paint(pad: PadFrame) {
    if (this.identity !== pad.identity) this.render(pad)
    this.mask = rawFaceMask(pad)
    const keys = menuKeys(pad.layout)
    if (this.calibration) {
      const step = this.calibration.step
      const result = this.calibration.press(this.mask)
      if (result) this.save(pad, result)
      else if (this.calibration.step !== step) this.change()
      return true
    }
    if (!this.showing) {
      if (pad.pressed.has(keys.order)) this.switcher.click()
      return this.showing
    }
    if (pad.held.has(keys.ok) && pad.held.has(keys.back)) {
      this.switcher.click()
      return true
    }
    this.sticks.forEach((stick, i) => {
      const pos = i ? pad.right : pad.left
      const offset =
        'translate(' + Math.round((pos?.x ?? 0) * 128) + '%,' + Math.round((pos?.y ?? 0) * 128) + '%)'
      if (stick.style.transform !== offset) stick.style.transform = offset
    })
    for (const cap of this.caps)
      cap.classList.toggle('is-pressed', pad.held.has(Number(cap.dataset.padButton)))
    return true
  }
}
