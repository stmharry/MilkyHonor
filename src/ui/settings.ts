import { soloAI, saveSoloAI } from './solo-ai.ts'
import { picker as field, toggle, volume, showChoice } from './fields.ts'
import { interfaceStyle, setInterfaceStyle } from './interface-style.ts'
import { tr, tx } from '../i18n.ts'
import { prefs, qualityNames, savePrefs, showFpsLabel, type Prefs } from '../prefs.ts'
import { account } from '../meta/account.ts'
import type { Sound } from '../view/audio.ts'
import { endingNames, isEnding, musicMode, trackNames, tracks } from '../view/music.ts'
import type { Surface } from '../view/surface.ts'
import { help, promptBox } from './dialog.ts'
import { accountBadge } from './account.ts'
import { canVibrate } from './haptics.ts'
import { icon } from './icons.ts'
import './settings.css'

// The three panels stay mounted. Changing a tab must never start a song,
// overwrite an in-progress name or move the dialog's bottom actions.
function bindTabs(panel: HTMLDialogElement) {
  const tabs = Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-settings-tab]'))
  const panes = panel.querySelectorAll<HTMLElement>('[role=tabpanel]')
  const list = panel.querySelector<HTMLElement>('[role=tablist]')!
  const activate = (index: number, focus = false) => {
    tabs.forEach((button, i) => {
      button.setAttribute('aria-selected', String(i === index))
      button.tabIndex = i === index ? 0 : -1
      panes[i].hidden = i !== index
    })
    if (focus) tabs[index].focus({ preventScroll: true })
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
  activate(0)
}

export function settings(surface: Surface, sound: Sound, leave?: () => void, online = false) {
  const l = prefs.lang,
    t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
  const quality = Object.entries(qualityNames)
  const vibration = canVibrate()
  const title = leave && !online ? t('暫停', 'Paused', '暂停') : t('設定', 'Settings', '设置')
  const tabs = [
    ['audio', 'sound', t('音訊', 'Audio', '音频')],
    ['display', 'eye', t('顯示', 'Display', '显示')],
    ['controls', 'settings', t('對戰', 'Battle', '对战')],
  ]
  const slider = (key: 'music' | 'effects', label: string) =>
    volume(label, key, Math.round(prefs[key] * 100))
  const audio = t('背景音樂', 'Soundtrack', '背景音乐')
  const display = t('畫質', 'Quality', '画质')
  const lang = t('語言', 'Language', '语言')
  const style = t('介面風格', 'Interface Style', '界面风格')
  const shake = t('擊殺與施放技能時震動', 'Vibrate on kills & casts', '击杀与施放技能时震动')
  const setting = (label: string, key: string, on: boolean) =>
    `<label>${label}${toggle(label, key, on)}</label>`
  const group = (id: string, content: string) =>
    `<div id="prefs-${id}" class="pref-pane" role="tabpanel" aria-labelledby="tab-${id}" ${id === 'audio' ? '' : 'hidden'}>${content}</div>`
  const panel = promptBox(
    title,
    `
    <nav class="ui-tabs-bar" role="tablist" aria-label="${title}">${tabs.map(([id, glyph, label]) => `<button type="button" id="tab-${id}" data-settings-tab="${id}" role="tab" aria-controls="prefs-${id}">${icon(glyph, 20)}<span>${label}</span></button>`).join('')}</nav>
    ${group(
      'audio',
      `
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
      </div>
      ${slider('music', t('音樂', 'Music', '音乐'))}
      ${slider('effects', t('音效', 'Effects'))}
      <div class="pref-switches">
        ${setting(t('靜音', 'Mute', '静音'), 'data-mute', prefs.muted)}
        ${setting(t('英雄語音', 'Hero voices', '英雄语音'), 'data-hero-voices', prefs.heroVoices)}
      </div>`,
    )}
    ${group(
      'display',
      `
      <label>${display}${field(
        display,
        'data-quality',
        quality.map(([value, name]) => ({ value, label: tr(l, name) })),
        prefs.quality,
      )}</label>
      ${setting(tr(l, showFpsLabel), 'data-show-fps', prefs.showFps)}
      <label><span>${lang}<small>${leave ? t('回到大廳後套用', 'Applies on returning home', '回到大厅后应用') : t('關閉設定後套用', 'Applies when you close settings', '关闭设置后应用')}</small></span>
        ${field(
          lang,
          'data-locale',
          [
            { value: 'tw', lang: 'zh-Hant', label: '繁體中文' },
            { value: 'en', lang: 'en', label: 'English' },
            { value: 'cn', lang: 'zh-Hans', label: '简体中文' },
          ],
          l,
        )}
      </label>
      <label>${style}${field(
        style,
        'data-interface-style',
        [
          { value: 'classic', label: t('經典', 'Classic', '经典') },
          { value: 'prestige', label: t('奶蛙臻享（預覽）', 'Naiwa Prestige (Preview)', '奶蛙臻享（预览）') },
        ],
        interfaceStyle(),
      )}</label>
      ${document.fullscreenEnabled ? `<button class="ui-btn ui-btn--secondary" data-full>${icon('fullscreen', 19)}${t('全螢幕', 'Fullscreen', '全屏')}</button>` : ''}
    `,
    )}
    ${group(
      'controls',
      `
      ${!online ? `<div class="solo-setting"><span>${t('AI 難度', 'AI difficulty', 'AI 难度')}${leave ? `<small>${t('下一局套用', 'Applies next match', '下一局应用')}</small>` : ''}</span>${soloAI()}</div>` : ''}
      ${!leave ? `<label><span>${t('暱稱', 'Nickname', '昵称')}<small hidden>${t('在上方的帳號中修改', 'Edit in Account above', '在上方的账号中修改')}</small></span><input maxlength="14" autocomplete="off" placeholder="${t('使用英雄名稱', 'Use hero name', '使用英雄名称')}"></label>` : ''}
      <label><span>${shake}
        <small>${vibration ? t('靜音時停用', 'Off when muted', '静音时停用') : t('此裝置不支援', 'Unavailable on this device', '此设备不支持')}</small></span>
        ${toggle(shake, 'data-haptics', vibration && prefs.haptics, !vibration)}</label>
      <p class="pref-tip">${icon('info', 20)}${t('拖曳技能瞄準，放手施放。拖至右上角可取消。', 'Drag a skill to aim. Release to cast or drag to the top right to cancel.', '拖动技能瞄准，松手施放。拖至右上角可取消。')}</p>
    `,
    )}
    <footer>
      <button class="ui-btn ui-btn--ghost" data-guide>${icon('help', 19)}${t('指南', 'Guide')}</button>
      ${online ? `<small role="status">${t('線上對戰仍在進行', 'Match in progress', '在线对战仍在进行')}</small>` : ''}
      ${leave ? `<button class="ui-btn ui-btn--danger" data-abandon>${t('離開', 'Leave', '离开')}</button>` : ''}
      <button class="ui-btn ui-btn--primary" data-dismiss>${leave ? t('繼續', 'Resume', '继续') : t('完成', 'Done')}</button>
    </footer>`,
    'preferences',
  )
  bindTabs(panel)
  const ai = panel.querySelector<HTMLButtonElement>('[name=difficulty]')
  if (ai) ai.onchange = () => saveSoloAI(ai)
  const locale = panel.querySelector<HTMLButtonElement>('[data-locale]')!
  locale.onchange = () => {
    prefs.lang = locale.value as Prefs['lang']
    savePrefs()
  }
  const stylePicker = panel.querySelector<HTMLButtonElement>('[data-interface-style]')!
  stylePicker.onchange = () => setInterfaceStyle(stylePicker.value === 'prestige' ? 'prestige' : 'classic')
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
      label +
      ' · ' +
      mode +
      (!isEnding(id) && picker.value === 'auto' ? ' · ' + position + '/' + count : '')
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
  const name = panel.querySelector<HTMLInputElement>('[maxlength]')
  if (name) {
    // Only Home settings allow account changes. Keep the pause menu and
    // active match bound to the identity that entered the game.
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ui-btn ui-btn--ghost'
    button.dataset.accountSettings = ''
    button.hidden = true
    panel.querySelector('header [data-dismiss]')!.before(button)
    const stopBadge = accountBadge(button, l)
    const hint = name.closest('label')!.querySelector('small')!
    const placeholder = name.placeholder
    const stopName = account.subscribe(({ user, handle, needsHandle }) => {
      // A login, rename or logout takes precedence even over a focused field.
      // Guests and older hosts without handle support still edit locally.
      const managed = !!user && (handle !== undefined || needsHandle !== undefined)
      if (managed || name.readOnly || document.activeElement !== name)
        name.value = managed ? handle ?? '' : prefs.name
      name.readOnly = managed
      hint.hidden = !managed
      name.placeholder = managed ? t('尚未設定', 'Not set', '尚未设置') : placeholder
    })
    panel.addEventListener('close', () => {
      stopBadge()
      stopName()
    }, { once: true })
    name.oninput = () => {
      if (!name.readOnly) prefs.name = name.value.trim()
    }
    name.onchange = () => {
      if (name.readOnly || !account.state.enabled) return
      savePrefs()
      try {
        localStorage.setItem('honor-of-milky.nickname', prefs.name)
      } catch {
        /* The active nickname remains available in memory. */
      }
    }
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
        prefs[input.dataset.level as 'music' | 'effects'] =
          Number(input.getAttribute('aria-valuenow')) / 100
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
        document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen()
      )
        .catch(() => {})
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
