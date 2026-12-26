import { tx, tr } from '../i18n.ts'
import { prefs, qualityNames, savePrefs, type Prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import { SPELLS, type HeroId } from '../sim/types.ts'
import type { Sound } from '../view/audio.ts'
import { musicMode, trackNames, tracks } from '../view/music.ts'
import type { Surface } from '../view/surface.ts'
import { canVibrate } from './haptics.ts'
import { icon } from './icons.ts'
import { spells, spellDetails } from './words.ts'
import './settings.css'

export const popups = {
  get open() {
    return !!document.querySelector('dialog.prompt[open]')
  },
  close() {
    document.querySelector<HTMLDialogElement>('dialog.prompt[open]')?.close()
  },
}

export function promptBox(title: string, html: string) {
  const l = prefs.lang
  const el = document.createElement('dialog')
  el.className = 'prompt'
  el.setAttribute('aria-label', title)
  el.innerHTML = `<header><h2>${title}</h2><button data-dismiss aria-label="${tx(l, '關閉', 'Close', '关闭')}">${icon('close')}</button></header><section>${html}</section>`
  // A dialog opened on pointer-down may receive the matching compatibility
  // click on its backdrop. Only dismiss a gesture that also began here.
  let backdrop = false
  el.addEventListener('pointerdown', (e) => {
    backdrop = e.target === el
  })
  el.addEventListener('pointercancel', () => {
    backdrop = false
  })
  el.addEventListener('click', (e) => {
    if ((backdrop && e.target === el) || (e.target instanceof Element && e.target.closest('[data-dismiss]')))
      el.close()
    backdrop = false
  })
  el.addEventListener('close', () => el.remove(), { once: true })
  document.body.append(el)
  el.showModal()
  return el
}

export function skills(id: HeroId) {
  const h = heroes[id],
    l = prefs.lang
  return promptBox(
    tr(l, h.name) + ' · ' + tx(l, '技能', 'Abilities'),
    [h.passive, ...h.skills]
      .map(
        (s, i) =>
          `<article class="skill-row"><span class="medallion">${icon(id + '-' + (i ? i - 1 : 'p'), 54)}</span><div><h3>${tr(l, s.name)}<small>${i ? ['Q', 'E', 'R'][i - 1] + ' · ' + h.skills[i - 1].cd + 's' : tx(l, '被動', 'Passive', '被动')}</small></h3><p>${tr(l, s.desc)}</p></div></article>`,
      )
      .join(''),
  )
}

export function chooseSpell(again: () => void) {
  const l = prefs.lang
  const panel = promptBox(
    tx(l, '召喚師技能', 'Summoner spell', '召唤师技能'),
    SPELLS.map(
      (s) =>
        `<button data-spell="${s}" class="skill-row" aria-pressed="${prefs.spell === s}"><span class="medallion">${icon(s, 51)}</span><div><h3>${tr(l, spells[s])}</h3><p>${tr(l, spellDetails[s])}</p></div></button>`,
    ).join(''),
  )
  panel.querySelectorAll<HTMLButtonElement>('[data-spell]').forEach(
    (btn) =>
      (btn.onclick = () => {
        prefs.spell = btn.dataset.spell as Prefs['spell']
        savePrefs()
        panel.close()
        again()
      }),
  )
}

export function help() {
  const l = prefs.lang
  const t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
  return promptBox(
    t('戰場指南', 'Field guide', '战场指南'),
    `<div class="guide">` +
      [
        [
          t('勝利條件', 'Victory', '胜利条件'),
          t(
            '跟著己方小兵摧毀一路的所有防禦塔，再擊破敵方水晶。小兵先進塔，才有人替你挨打。',
            'Escort your wave. Break every tower on one lane, then destroy the enemy crystal. Let the minions take the first shot.',
            '跟着己方小兵摧毁一路的所有防御塔，再击破敌方水晶。小兵先进塔，才有人替你挨打。',
          ),
        ],
        [
          t('觸控', 'Touch', '触控'),
          t(
            '左下方拖曳移動，按住普攻連打。拖曳技能瞄準，放手施放；拖到右上角取消。點敵方頭像鎖定。',
            'Drag on the left to move. Hold attack to repeat. Drag a skill to aim and release to cast, or drag to the upper-right cross to cancel. Tap a portrait to lock on.',
            '左下方拖动移动，按住普攻连打。拖动技能瞄准，松手施放，拖到右上角取消。点敌方头像锁定。',
          ),
        ],
        [
          t('鍵盤與滑鼠', 'Keys & mouse', '键盘与鼠标'),
          t(
            'WASD 或右鍵移動，右鍵指定敵人。空白鍵普攻，X 補刀，C 推塔。Q、E（或 Shift+W）、R 施放技能。輕按 D 或 Shift+D 召喚技，長按 D 向右。F 恢復，B 回城，G 裝備。',
            'WASD or right-click to move, right-click a target to attack. Space attacks, X last-hits, C pushes. Q, E (or Shift+W), R cast skills. Tap D or use Shift+D to cast your spell. Hold D to move right. F heals, B recalls, G uses an item.',
            'WASD 或右键移动，右键指定敌人。空格键普攻，X 补刀，C 推塔。Q、E（或 Shift+W）、R 施放技能。轻按 D 或 Shift+D 召唤技，长按 D 向右。F 恢复，B 回城，G 装备。',
          ),
        ],
        [
          t('控制器', 'Gamepad'),
          t(
            '左搖桿移動，右搖桿瞄準。RB、LB、LT 施放技能，A 或 RT 普攻，B 取消，X 補刀，Y 推塔。方向鍵上召喚、下恢復、左回城、右裝備。',
            'Left stick moves, right stick aims. RB, LB and LT cast. A or RT attacks, B cancels, X last-hits and Y pushes. D-pad up casts, down heals, left recalls and right uses gear.',
            '左摇杆移动，右摇杆瞄准。RB、LB、LT 施放技能，A 或 RT 普攻，B 取消，X 补刀，Y 推塔。方向键上召唤、下恢复、左回城、右装备。',
          ),
        ],
        [
          t('隊伍訊號', 'Team signals', '队伍信号'),
          t(
            '輕點小地圖標記位置。點右側訊號或按 P 可呼叫隊友或傳送表情。集合、撤退和進攻野區首領會引導附近的電腦隊友。',
            'Tap the minimap to mark a spot. Open the right-side signal menu or press P to call your team or send an emote. Nearby bots can gather, retreat or help take a boss.',
            '轻点小地图标记位置。点右侧信号或按 P 可呼叫队友或发送表情。集合、撤退和进攻野区首领会引导附近的电脑队友。',
          ),
        ],
        [
          t('單中大亂鬥', 'ARAM', '单中大乱斗'),
          t(
            '每人兩次重抽，隊伍可自由交換候補英雄。離開泉水後，陣亡或重生時才能買賣。無法回城，泉水不回血。靠近發光的神壇，和附近隊友一起回復生命與魔力。八分鐘後，每波都有先鋒。',
            'Each player gets two rerolls. Swap freely with your team bench. After leaving base, trade again when dead or freshly respawned. No recall or fountain healing. Take a glowing shrine to restore health and mana to nearby teammates and yourself. Vanguards join each wave after eight minutes.',
            '每人两次重抽，队伍可自由交换候补英雄。离开泉水后，阵亡或重生时才能买卖。无法回城，泉水不回血。靠近发光的神坛，和附近队友一起回复生命与法力。',
          ),
        ],
        [
          t('野區與推進', 'Jungle & siege', '野区与推进'),
          t(
            '紅爸爸讓普攻灼燒減速，藍爸爸加快回魔與冷卻。暴君強化全隊，主宰派出三路先鋒。峽谷 12 分後每波多一輛推車兵。單挑 6 分 30 秒後，搶下中央金色符文可召喚一波先鋒。',
            'Red adds burn and slow. Blue recovers mana and shortens cooldowns. Tyrant buffs the team. Overlord sends vanguards down all three lanes. Canyon waves gain a siege cart after 12m. In duels, take the golden center rune after 6m 30s to call a vanguard.',
            '红爸爸让普攻灼烧减速，蓝爸爸加快回魔与冷却。暴君强化全队，主宰派出三路先锋。峡谷 12 分后每波多一辆推车兵。单挑 6 分 30 秒后，抢下中央金色符文可召唤一波先锋。',
          ),
        ],
        [
          t('情報與補給', 'Vision & gear', '情报与补给'),
          t(
            '拖曳小地圖查看戰況。草叢可隱蔽，靠近就會被看見。地圖下方可一按買裝。商店可預購兩件，峽谷與單挑可邊走邊買，點上方比分查看雙方裝備。',
            'Drag the map to peek. Brush hides you until enemies approach. Reserve two items in the shop. In Canyon and Duel, buy on the move below the minimap. Tap the score to inspect both teams.',
            '拖动小地图查看战况。草丛可隐蔽，靠近就会被看见。地图下方可一按买装。商店可预购两件，峡谷与单挑可边走边买，点上方比分查看双方装备。',
          ),
        ],
      ]
        .map(([name, body]) => `<article><h3>${name}</h3><p>${body}</p></article>`)
        .join('') +
      '</div>',
  )
}

export function settings(surface: Surface, sound: Sound, leave?: () => void, online = false) {
  const l = prefs.lang,
    t = (tw: string, en: string, cn = tw) => tx(l, tw, en, cn)
  const quality = Object.entries(qualityNames)
  const vibration = canVibrate()
  const panel = promptBox(
    leave && !online ? t('暫停', 'Paused', '暂停') : t('設定', 'Settings', '设置'),
    `
    ${!leave ? `<label>${t('暱稱', 'Nickname', '昵称')}<input maxlength="14" placeholder="${t('使用英雄名稱', 'Use hero name', '使用英雄名称')}"></label>` : ''}
    <label>${t('畫質', 'Quality', '画质')}<select data-quality>${quality.map(([q, title]) => `<option value="${q}" ${q === prefs.quality ? 'selected' : ''}>${tr(l, title)}</option>`).join('')}</select></label>
    <div class="music-row">
      <div class="music-choice">
        <span class="music-disc" aria-hidden="true"></span>
        <span class="music-title" aria-live="polite" aria-atomic="true"><small></small><strong data-track></strong></span>
        ${icon('right',15)}
        <select data-track-mode aria-label="${t('背景音樂','Soundtrack','背景音乐')}">
          <option value="auto">${t('自動輪播（推薦）','Auto Rotate (Recommended)','自动轮播（推荐）')}</option>
          ${tracks.map(id=>`<option value="${id}">${tr(l,trackNames[id])}</option>`).join('')}
        </select>
      </div>
      <button type="button" data-next-track>${icon('skip', 17)}${t('下一首', 'Next Track', '下一首')}</button>
    </div>
    <label>${t('音樂', 'Music', '音乐')}<input type="range" min="0" max="100" value="${Math.round(prefs.music * 100)}" data-level="music"></label>
    <label>${t('音效', 'Effects')}<input type="range" min="0" max="100" value="${Math.round(prefs.effects * 100)}" data-level="effects"></label>
    <label>${t('靜音', 'Mute', '静音')}<input type="checkbox" data-mute ${prefs.muted ? 'checked' : ''}></label>
    <label>${t('英雄語音', 'Hero voices', '英雄语音')}<input type="checkbox" data-hero-voices ${prefs.heroVoices ? 'checked' : ''}></label>
    <label>${t('顯示 FPS 與畫質', 'Show FPS & quality', '显示帧率与画质')}<input type="checkbox" data-show-fps ${prefs.showFps ? 'checked' : ''}></label>
    <label><span>${t('擊殺與施放技能時震動', 'Vibrate on kills & casts', '击杀与施放技能时震动')}
      <small>${vibration ? t('靜音時停用', 'Off when muted', '静音时停用') : t('此裝置不支援', 'Unavailable on this device', '此设备不支持')}</small></span>
      <input type="checkbox" data-haptics ${vibration ? (prefs.haptics ? 'checked' : '') : 'disabled'}></label>
    ${online ? `<p>${t('連線對戰仍在進行。', 'The online match is still running.', '连线对战仍在进行。')}</p>` : ''}
    <footer><button data-guide>${icon('help', 19)}${t('指南', 'Guide')}</button>${document.fullscreenEnabled ? `<button data-full>${icon('fullscreen', 19)}${t('全螢幕', 'Fullscreen', '全屏')}</button>` : ''}
    ${leave ? `<button data-abandon>${t('離開', 'Leave', '离开')}</button>` : ''}
    <button class="bronze" data-dismiss>${leave ? t('繼續', 'Resume', '继续') : t('完成', 'Done')}</button></footer>`,
  )
  const row = panel.querySelector<HTMLElement>('.music-row')!
  const track = row.querySelector<HTMLElement>('[data-track]')!
  const picker = row.querySelector<HTMLSelectElement>('[data-track-mode]')!
  const caption = row.querySelector('small')!
  const stopObserving = sound.music.observe(() => {
    const { id, position, count, playing } = sound.music.current
    row.classList.toggle('playing', playing)
    picker.value = sound.music.selected
    const mode = sound.music.usingFallback ? t('備用曲目','Fallback','备用曲目') :
      picker.value === 'auto' ? t('自動輪播','Auto','自动轮播') : t('單曲循環','Repeat','单曲循环')
    const label = playing ? t('背景音樂', 'Music', '背景音乐') : t('已暫停', 'Paused', '已暂停')
    caption.textContent = label + ' · ' + mode + (picker.value==='auto' ? ' · ' + position + '/' + count : '')
    if (track.dataset.track !== id) {
      track.dataset.track = id
      track.textContent = tr(l, trackNames[id])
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
    name.value = prefs.name
    name.oninput = () => {
      prefs.name = name.value.trim()
    }
  }
  const q = panel.querySelector<HTMLSelectElement>('[data-quality]')!
  q.onchange = () => {
    prefs.quality = q.value as Prefs['quality']
    surface.quality(prefs.quality)
  }
  const mute = panel.querySelector<HTMLInputElement>('[data-mute]')!
  mute.onchange = () => {
    if (prefs.muted !== mute.checked) sound.toggle()
  }
  const voices = panel.querySelector<HTMLInputElement>('[data-hero-voices]')!
  voices.onchange = () => {
    prefs.heroVoices = voices.checked
    sound.sync()
    savePrefs()
  }
  const fps = panel.querySelector<HTMLInputElement>('[data-show-fps]')!
  const haptics = panel.querySelector<HTMLInputElement>('[data-haptics]')!
  fps.onchange = () => {
    prefs.showFps = fps.checked
    savePrefs()
  }
  haptics.onchange = () => {
    prefs.haptics = haptics.checked
    savePrefs()
  }
  panel.querySelectorAll<HTMLInputElement>('[data-level]').forEach(
    (input) =>
      (input.oninput = () => {
        prefs[input.dataset.level as 'music' | 'effects'] = Number(input.value) / 100
        if (prefs.muted) {
          sound.toggle()
          mute.checked = false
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
        t('離開戰場？', 'Leave match?', '离开战场？'),
        `<p>${online ? t('隊友將由電腦接手。', 'A bot will take your place.', '队友将由电脑接手。') : t('本局將結束，沒有結算獎勵。', 'This match will end without rewards.', '本局将结束，没有结算奖励。')}</p><footer><button data-dismiss>${t('取消', 'Cancel')}</button><button class="bronze" data-leave>${t('確定離開', 'Leave', '确定离开')}</button></footer>`,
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
