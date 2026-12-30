import { soloAI, saveSoloAI } from './solo-ai.ts'
import { picker as field, toggle, volume, showChoice } from './fields.ts'
import { tr, tx } from '../i18n.ts'
import type { TeamPlay } from '../net/team-play.ts'
import { fpsCaps, prefs, qualityNames, savePrefs, showFpsLabel, type Prefs } from '../prefs.ts'
import type { Sound } from '../view/audio.ts'
import { endingNames, isEnding, musicMode, trackNames, tracks } from '../view/music.ts'
import type { Surface } from '../view/surface.ts'
import { help, promptBox } from './dialog.ts'
import { mountAccount } from './account.ts'
import { stickerSettings } from './sticker-settings.ts'
import { canVibrate } from './haptics.ts'
import { icon } from './icons.ts'
import { clock, label } from './hud/markup.ts'
import './settings.css'

export type SettingsTab = 'account' | 'audio' | 'display' | 'controls'
type SettingsOptions = {
  initialTab?: SettingsTab
  offlineReady?: boolean
  leave?: () => void
  online?: boolean
  teamPlay?: TeamPlay
  replayTips?: () => void
}

// All panes stay mounted. Changing a tab must never start a song,
// overwrite an in-progress name or move the dialog's bottom actions.
function bindTabs(panel: HTMLDialogElement, initialTab: SettingsTab) {
  const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-settings-tab]'))
  const panes = panel.querySelectorAll<HTMLElement>('[role=tabpanel]')
  const list = panel.querySelector<HTMLElement>('[role=tablist]')!
  const activate = (index: number, focus = false) => {
    tabs.forEach((button, i) => {
      button.setAttribute('aria-selected', String(i === index))
      button.tabIndex = i === index ? 0 : -1
      panes[i].hidden = i !== index
    })
    if (focus) {
      tabs[index].focus({ preventScroll: true })
      tabs[index].scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }
  tabs.forEach((button, i) => {
    button.onclick = () => activate(i)
    button.onkeydown = (e) => {
      const next = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (!next && e.key !== 'Home' && e.key !== 'End') return
      e.preventDefault()
      e.stopPropagation()
      activate(
        e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + next! + tabs.length) % tabs.length,
        true,
      )
    }
  })
  const direction = matchMedia('(orientation: landscape) and (min-width: 520px)')
  const sync = () => list.setAttribute('aria-orientation', direction.matches ? 'vertical' : 'horizontal')
  direction.addEventListener('change', sync)
  panel.addEventListener('close', () => direction.removeEventListener('change', sync), { once: true })
  sync()
  activate(
    Math.max(
      0,
      tabs.findIndex((button) => button.dataset.settingsTab === initialTab),
    ),
  )
}

function card(title: string, glyph: string, content: string) {
  return `<div class="pref-card"><h3 class="pref-heading">${icon(glyph, 19)}${title}</h3>${content}</div>`
}

function bindSurrender(panel: HTMLDialogElement, play: TeamPlay) {
  const start = panel.querySelector<HTMLButtonElement>('[data-surrender]')!
  const wait = start.querySelector('time')!
  const refresh = () => {
    const left = Math.ceil(play.availableAt - play.now)
    const hidden = !Number.isFinite(left)
    const disabled = hidden || left > 0 || !!play.vote
    if (start.hidden !== hidden) start.hidden = hidden
    if (start.disabled !== disabled) start.disabled = disabled
    label(wait, hidden || left <= 0 ? '' : clock(left))
  }
  refresh()
  // Online play continues under Settings. The host can also waive the gate
  // early, or apply a fresh cooldown while the player is in another tab.
  const timer = setInterval(refresh, 250)
  panel.addEventListener('close', () => clearInterval(timer), { once: true })
  start.onclick = () => {
    refresh()
    if (!panel.open || start.disabled) return
    start.disabled = true
    play.surrender(true)
    panel.close()
  }
}

export function settings(surface: Surface, sound: Sound, options: SettingsOptions = {}) {
  const { leave, online = false, offlineReady = false, initialTab = leave ? 'audio' : 'account' } = options
  const l = prefs.lang,
    t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
  const quality = Object.entries(qualityNames)
  const play = online && leave && Number.isFinite(options.teamPlay?.availableAt) ? options.teamPlay : undefined
  const vibration = canVibrate()
  const title = !leave
    ? t('帳號與設定', 'Account & Settings', '账号与设置')
    : online
      ? t('設定', 'Settings', '设置')
      : t('暫停', 'Paused', '暂停')
  const tabs: [SettingsTab, string, string][] = [
    ['audio', 'sound', t('音訊', 'Audio', '音频')],
    ['display', 'eye', t('顯示', 'Display', '显示')],
    ['controls', 'duel', t('操作', 'Controls', '操作')],
  ]
  if (!leave) tabs.unshift(['account', 'account', t('帳號', 'Account', '账号')])
  const slider = (key: 'music' | 'effects', label: string) => volume(label, key, Math.round(prefs[key] * 100))
  const audio = t('背景音樂', 'Soundtrack', '背景音乐')
  const display = t('畫質', 'Quality', '画质')
  const frameRate = t('FPS 上限', 'FPS cap', '帧率上限')
  const lang = t('語言', 'Language', '语言')
  const shake = t('擊殺與施放技能時震動', 'Vibrate on kills & casts', '击杀与施放技能时震动')
  const setting = (label: string, key: string, on: boolean) =>
    `<label class="pref-row">${label}${toggle(label, key, on)}</label>`
  const soundtrack = `
    <div class="music-row">
      ${field(
        audio,
        'data-track-mode',
        [
          {
            value: 'auto',
            label: t('自動輪播（推薦）', 'Auto Rotate (Recommended)', '自动轮播（推荐）'),
            mark: icon('sound', 22),
          },
          ...tracks.map((value, i) => ({
            value,
            label: tr(l, trackNames[value]),
            mark: `<b aria-hidden="true">${String(i + 1).padStart(2, '0')}</b>`,
          })),
        ],
        sound.music.selected,
        `<span class="music-disc" aria-hidden="true"></span>
        <span class="music-title" aria-live="polite" aria-atomic="true"><small></small><strong data-track></strong></span>
        ${icon('right', 15)}`,
      )}
      <button type="button" class="ui-btn ui-btn--secondary" data-next-track>${icon('skip', 18)}<span>${t('下一首', 'Next Track', '下一首')}</span></button>
    </div>`
  const mix = `
    ${slider('music', t('音樂', 'Music', '音乐'))}
    ${slider('effects', t('音效', 'Effects'))}
    <div class="pref-switches">
      ${setting(t('靜音', 'Mute', '静音'), 'data-mute', prefs.muted)}
      ${setting(t('英雄語音', 'Hero voices', '英雄语音'), 'data-hero-voices', prefs.heroVoices)}
    </div>`
  const graphics = `
    <label class="pref-row">${display}${field(
      display,
      'data-quality',
      quality.map(([value, name]) => ({ value, label: tr(l, name) })),
      prefs.quality,
    )}</label>
    <label class="pref-row">${frameRate}${field(
      frameRate,
      'data-fps-cap',
      fpsCaps.map((cap) => ({ value: String(cap), label: cap + ' FPS' })),
      String(prefs.fpsCap),
    )}</label>
    ${setting(tr(l, showFpsLabel), 'data-show-fps', prefs.showFps)}`
  const language = `
    <label class="pref-row">
      <small id="prefs-locale-hint">${leave ? t('回到大廳後套用', 'Applies on returning home', '回到大厅后应用') : t('關閉設定後套用', 'Applies when you close settings', '关闭设置后应用')}</small>
      ${field(
        lang,
        'data-locale aria-describedby="prefs-locale-hint"',
        [
          { value: 'tw', lang: 'zh-Hant', label: '繁體中文' },
          { value: 'en', lang: 'en', label: 'English' },
          { value: 'cn', lang: 'zh-Hans', label: '简体中文' },
        ],
        l,
      )}
    </label>`
  const screen = `
    <div data-screen-actions>
      ${document.fullscreenEnabled ? `<button class="ui-btn ui-btn--secondary" data-full>${icon('fullscreen', 19)}${t('全螢幕', 'Fullscreen', '全屏')}</button>` : ''}
    </div>`
  const feedback = `
    ${!online ? `<div class="solo-setting"><span>${t('AI 難度', 'AI difficulty', 'AI 难度')}${leave ? `<small>${t('下一局套用', 'Applies next match', '下一局应用')}</small>` : ''}</span>${soloAI()}</div>` : ''}
    <label class="pref-row"><span>${shake}
      <small>${vibration ? t('靜音時停用', 'Off when muted', '静音时停用') : t('此裝置不支援', 'Unavailable on this device', '此设备不支持')}</small></span>
      ${toggle(shake, 'data-haptics', vibration && prefs.haptics, !vibration)}</label>
    <div class="pref-replay">
      <small id="prefs-tips-status" role="status">${t('首局操作提示', 'First-match tips', '首局操作提示')}</small>
      <button type="button" class="ui-btn ui-btn--ghost" data-replay-tips aria-describedby="prefs-tips-status">${t('重播提示', 'Replay Tips', '重播提示')}</button>
    </div>`
  const aimTip = () =>
    prefs.aimCancelMode === 'distance'
      ? t(
          '拖曳技能瞄準，放手施放。要取消，拉出圓圈再放手。',
          'Drag a skill to aim and release to cast. To cancel, release outside the ring.',
          '拖动技能瞄准，松手施放。要取消，拖出圆圈再松手。',
        )
      : t(
          '拖曳技能瞄準，放手施放。要取消，拖到右上角的 × 再放手。',
          'Drag a skill to aim and release to cast. To cancel, release over the × at the top right.',
          '拖动技能瞄准，松手施放。要取消，拖到右上角的 × 再松手。',
        )
  function control<K extends 'targetPriority' | 'joystickMode' | 'controlScale' | 'aimCancelMode'>(
    key: K,
    attr: string,
    label: string,
    choices: { value: Prefs[K]; label: string }[],
  ) {
    const hint = key === 'aimCancelMode' ? ' aria-describedby="prefs-aim-tip"' : ''
    return {
      html: `<label class="pref-row">${label}${field(label, attr + hint, choices, prefs[key])}</label>`,
      bind(panel: HTMLDialogElement) {
        const button = panel.querySelector<HTMLButtonElement>(`[${attr}]`)!
        button.onchange = () => {
          const choice = choices.find((option) => option.value === button.value)
          if (!choice) return
          prefs[key] = choice.value
          savePrefs()
          if (key === 'aimCancelMode') panel.querySelector('#prefs-aim-tip')!.textContent = aimTip()
        }
      },
    }
  }
  const controls = [
    control('targetPriority', 'data-target-priority', t('優先目標', 'Target priority', '优先目标'), [
      { value: 'lowestPct', label: t('血量比例最低', 'Lowest HP %') },
      { value: 'lowestHp', label: t('血量最低', 'Lowest HP') },
      { value: 'nearest', label: t('距離最近', 'Nearest', '距离最近') },
    ]),
    control('joystickMode', 'data-joystick-mode', t('移動搖桿', 'Joystick', '移动摇杆'), [
      { value: 'floating', label: t('浮動', 'Floating', '浮动') },
      { value: 'fixed', label: t('固定', 'Fixed') },
    ]),
    control('controlScale', 'data-control-scale', t('按鍵大小', 'Control size', '按键大小'), [
      { value: 'compact', label: t('小', 'Compact') },
      { value: 'standard', label: t('標準', 'Standard', '标准') },
      { value: 'large', label: t('大', 'Large') },
    ]),
    control('aimCancelMode', 'data-aim-cancel-mode', t('取消瞄準', 'Cancel aim', '取消瞄准'), [
      { value: 'button', label: t('取消鍵', 'Cancel button', '取消键') },
      { value: 'distance', label: t('向外拉遠', 'Drag farther', '向外拉远') },
    ]),
  ]
  const controlRows = `
    <div class="pref-controls">${controls.map((control) => control.html).join('')}</div>
    <p class="pref-tip">${icon('info', 18)}<span id="prefs-aim-tip" role="status">${aimTip()}</span></p>`

  const stickers = stickerSettings(l)
  const panels: Record<SettingsTab, string> = {
    account: '',
    audio:
      card(audio, 'play', soundtrack) + card(t('音量與語音', 'Volume & voice', '音量与语音'), 'sound', mix),
    display:
      card(t('畫面與介面', 'Graphics & HUD', '画面与界面'), 'eye', graphics) +
      card(lang, 'settings', language) +
      card(t('應用程式與螢幕', 'App & screen', '应用与屏幕'), 'fullscreen', screen),
    controls:
      card(t('對戰與回饋', 'Gameplay & feedback', '对战与反馈'), 'duel', feedback) +
      card(t('瞄準與移動', 'Aim & movement', '瞄准与移动'), 'last', controlRows) +
      card(t('表情輪盤', 'Emote Wheel', '表情轮盘'), 'heart', stickers.html),
  }
  const panel = promptBox(
    title,
    `
    <nav class="ui-tabs-bar" role="tablist" aria-label="${title}">${tabs.map(([id, glyph, label]) => `<button type="button" id="tab-${id}" data-settings-tab="${id}" role="tab" aria-controls="prefs-${id}">${icon(glyph, 20)}<span>${label}</span></button>`).join('')}</nav>
    ${tabs
      .map(
        ([id]) => `<div class="pref-pane" id="prefs-${id}" data-scroll role="tabpanel"
      aria-labelledby="tab-${id}" hidden>${panels[id]}</div>`,
      )
      .join('')}
    <footer>
      <button class="ui-btn ui-btn--ghost" data-guide>${icon('help', 19)}${t('指南', 'Guide')}</button>
      ${play ? `<div class="pref-surrender">
        <button type="button" class="ui-btn ui-btn--danger" data-surrender disabled>
          ${t('發起投降', 'Vote to surrender', '发起投降')}<time></time>
        </button>
      </div>` : ''}
      ${online ? `<small role="status">${t('線上對戰仍在進行', 'Match in progress', '在线对战仍在进行')}</small>` : ''}
      ${leave ? `<button class="ui-btn ui-btn--danger" data-abandon>${t('離開', 'Leave', '离开')}</button>` : ''}
      <button class="ui-btn ui-btn--primary" data-dismiss>${leave ? t('繼續', 'Resume', '继续') : t('完成', 'Done')}</button>
    </footer>`,
    'preferences',
  )
  if (play) bindSurrender(panel, play)
  if (!leave) {
    const stopAccount = mountAccount(panel.querySelector<HTMLElement>('#prefs-account')!, l, offlineReady)
    panel.addEventListener('close', stopAccount, { once: true })
  }
  bindTabs(panel, initialTab)
  for (const control of controls) control.bind(panel)
  stickers.bind(panel)
  const ai = panel.querySelector<HTMLButtonElement>('[name=difficulty]')
  if (ai) ai.onchange = () => saveSoloAI(ai)
  panel.querySelector<HTMLButtonElement>('[data-replay-tips]')!.onclick = () => {
    // A replay during a match consumes the request on this very field.
    prefs.seenTips = !!options.replayTips
    savePrefs()
    options.replayTips?.()
    panel.querySelector('#prefs-tips-status')!.textContent = options.replayTips
      ? t('繼續對戰後顯示提示', 'Resume to see tips.', '继续对战后显示提示')
      : t('下一局將顯示提示', 'Tips will appear next match.', '下一局将显示提示')
  }
  const locale = panel.querySelector<HTMLButtonElement>('[data-locale]')!
  locale.onchange = () => {
    prefs.lang = locale.value as Prefs['lang']
    savePrefs()
  }
  const row = panel.querySelector<HTMLElement>('.music-row')!
  const track = row.querySelector<HTMLElement>('[data-track]')!
  const picker = row.querySelector<HTMLButtonElement>('[data-track-mode]')!
  const caption = row.querySelector('small')!
  const stopObserving = sound.music.observe(() => {
    const { id, position, count, playing } = sound.music.current
    row.classList.toggle('playing', playing)
    showChoice(picker, sound.music.selected)
    const mode = isEnding(id)
      ? t('結算', 'Result', '结算')
      : sound.music.usingFallback
        ? t('備用曲目', 'Fallback', '备用曲目')
        : picker.value === 'auto'
          ? t('自動輪播', 'Auto', '自动轮播')
          : t('單曲循環', 'Repeat', '单曲循环')
    const label = playing ? t('背景音樂', 'Music', '背景音乐') : t('已暫停', 'Paused', '已暂停')
    caption.textContent =
      label + ' · ' + mode + (!isEnding(id) && picker.value === 'auto' ? ' · ' + position + '/' + count : '')
    if (track.dataset.track !== id) {
      track.dataset.track = id
      track.textContent = tr(l, isEnding(id) ? endingNames[id] : trackNames[id])
    }
  })
  panel.addEventListener('close', stopObserving, { once: true })
  const saveTrack = () => {
    prefs.musicMode = sound.music.selected
    savePrefs()
  }
  picker.onchange = () => {
    sound.music.choose(musicMode(picker.value))
    saveTrack()
  }
  row.querySelector<HTMLButtonElement>('[data-next-track]')!.onclick = () => {
    sound.music.next()
    saveTrack()
  }
  const q = panel.querySelector<HTMLButtonElement>('[data-quality]')!
  q.onchange = () => {
    prefs.quality = q.value as Prefs['quality']
    surface.quality(prefs.quality)
  }
  const mute = panel.querySelector<HTMLButtonElement>('[data-mute]')!
  mute.onchange = () => {
    sound.setMuted(mute.ariaChecked === 'true')
  }
  const voices = panel.querySelector<HTMLButtonElement>('[data-hero-voices]')!
  voices.onchange = () => {
    prefs.heroVoices = voices.ariaChecked === 'true'
    sound.sync()
    savePrefs()
  }
  const cap = panel.querySelector<HTMLButtonElement>('[data-fps-cap]')!
  cap.onchange = () => {
    const choice = fpsCaps.find((value) => String(value) === cap.value)
    if (!choice) return
    prefs.fpsCap = choice
    savePrefs()
  }
  const fps = panel.querySelector<HTMLButtonElement>('[data-show-fps]')!
  const haptics = panel.querySelector<HTMLButtonElement>('[data-haptics]')!
  fps.onchange = () => {
    prefs.showFps = fps.ariaChecked === 'true'
    savePrefs()
  }
  haptics.onchange = () => {
    prefs.haptics = haptics.ariaChecked === 'true'
    savePrefs()
  }
  panel.querySelectorAll<HTMLElement>('[data-level]').forEach(
    (input) =>
      (input.oninput = () => {
        prefs[input.dataset.level as 'music' | 'effects'] = Number(input.getAttribute('aria-valuenow')) / 100
        if (prefs.muted) {
          sound.setMuted(false)
          mute.ariaChecked = 'false'
        }
        sound.sync()
      }),
  )
  panel.querySelector<HTMLButtonElement>('[data-guide]')!.onclick = () => help()
  const full = panel.querySelector<HTMLButtonElement>('[data-full]')
  if (full)
    full.onclick = () => {
      void (
        document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
      ).catch(() => {})
    }
  if (leave)
    panel.querySelector<HTMLButtonElement>('[data-abandon]')!.onclick = () => {
      const confirm = promptBox(
        t('離開對戰？', 'Leave match?', '离开对战？'),
        `<p>${online ? t('電腦將接手你的英雄。', 'A bot will take your place.', '电脑将接手你的英雄。') : t('本局將結束，沒有結算獎勵。', 'This match will end without rewards.', '本局将结束，没有结算奖励。')}</p><footer><button class="ui-btn ui-btn--secondary" data-dismiss>${t('取消', 'Cancel')}</button><button class="ui-btn ui-btn--danger" data-leave>${t('確定離開', 'Leave', '确定离开')}</button></footer>`,
      )
      confirm.querySelector<HTMLButtonElement>('[data-leave]')!.onclick = () => {
        confirm.close()
        panel.close()
        leave()
      }
    }
  panel.addEventListener('close', savePrefs)
  return panel
}
