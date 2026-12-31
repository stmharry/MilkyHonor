import { tx, tr } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { heroes } from '../sim/heroes.ts'
import type { HeroId } from '../sim/types.ts'
import { icon } from './icons.ts'
import { statText } from './stat-text.ts'
import { portrait } from './words.ts'
import './dialog.css'

export const popups = {
  get open() {
    return !!document.querySelector('dialog.prompt[open]')
  },
  close() {
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog.prompt[open]')
    dialogs[dialogs.length - 1]?.close()
  },
}

export function promptBox(title: string, html: string, variant = '') {
  const l = prefs.lang
  const el = document.createElement('dialog')
  el.className = 'prompt ui-modal'
  if (variant) el.classList.add(variant)
  el.setAttribute('aria-label', title)
  el.innerHTML = `<header><h2 tabindex="-1" autofocus>${title}</h2><button class="ui-close" data-dismiss aria-label="${tx(l, '關閉', 'Close', '关闭')}">${icon('close')}</button></header><section>${html}</section>`
  // On a compact phone the HUD's settings button can sit directly under
  // the new dialog's X. Ignore the opening tap's retargeted click.
  let backdrop = false
  let pressed = false
  el.addEventListener('pointerdown', (e) => {
    pressed = true
    backdrop = e.target === el
  })
  el.addEventListener('pointercancel', () => {
    pressed = backdrop = false
  })
  el.addEventListener('click', (e) => {
    const dismiss = e.target instanceof Element && e.target.closest('[data-dismiss]')
    if ((backdrop && e.target === el) || (dismiss && (pressed || e.detail === 0)))
      el.close()
    pressed = backdrop = false
  })
  el.addEventListener('close', () => el.remove(), { once: true })
  document.body.append(el)
  el.showModal()
  return el
}

export function skills(id: HeroId, opener?: HTMLElement, alternatives: readonly HeroId[] = []) {
  const l = prefs.lang
  const title = (hero: HeroId) => tr(l, heroes[hero].name) + ' · ' + tx(l, '技能', 'Abilities')
  const rows = (hero: HeroId) => {
    const h = heroes[hero]
    return [h.passive, ...h.skills]
      .map((s, i) => {
        const active = h.skills[i - 1]
        const info = active
          ? `${['Q', 'E', 'R'][i - 1]} · ${active.cd}s · ${statText(`${active.cost} MP`)}`
          : tx(l, '被動', 'Passive', '被动')
        return `<article class="skill-row">
          <span class="medallion">${icon(hero + '-' + (i ? i - 1 : 'p'), 54)}</span>
          <div><h3>${tr(l, s.name)}<small>${info}</small></h3>
            <p><span>${statText(tr(l, s.desc))}</span></p>
          </div>
        </article>`
      })
      .join('')
  }
  // A tap in WebKit doesn't focus the button. Give showModal a return target
  // even when it opens above the already-modal family picker.
  opener?.focus({ preventScroll: true })
  const dialog = promptBox(title(id), rows(id))
  if (alternatives.length) {
    // Only render a snapshot here. Browsing never invokes a pick, swap or reroll.
    const strip = document.createElement('div')
    strip.className = 'skill-choices'
    const section = dialog.querySelector('section')!
    for (const hero of [id, ...alternatives]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.skillHero = hero
      button.title = tr(l, heroes[hero].name)
      button.setAttribute('aria-label', title(hero))
      button.setAttribute('aria-pressed', String(hero === id))
      button.innerHTML = `<img alt="" src="${portrait(hero)}" draggable="false">`
      button.onclick = () => {
        strip.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
        button.setAttribute('aria-pressed', 'true')
        dialog.setAttribute('aria-label', title(hero))
        dialog.querySelector('h2')!.textContent = title(hero)
        section.innerHTML = rows(hero)
        section.scrollTop = 0
      }
      strip.append(button)
    }
    section.before(strip)
  }
  return dialog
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
            '左下搖桿移動，按住普攻連打。點敵方頭像鎖定，再點解除。拖曳技能瞄準，放手施放。',
            'Move with the left stick. Hold attack to repeat. Tap a portrait to lock or unlock. Drag a skill to aim and release to cast. ',
            '左下摇杆移动，按住普攻连打。点敌方头像锁定，再点解除。拖动技能瞄准，松手施放。',
          ) + (prefs.aimCancelMode === 'distance'
            ? t('拉出圓圈放手取消。', 'Release outside the ring to cancel.', '拖出圆圈松手取消。')
            : t('拖到右上角的 × 放手取消。', 'Release over the × to cancel.', '拖到右上角的 × 松手取消。')),
        ],
        [
          t('鍵盤與滑鼠', 'Keys & mouse', '键盘与鼠标'),
          t(
            'WASD 或右鍵移動，右鍵指定敵人。空白鍵普攻，X 補刀，V 推塔。Q、E（或 Shift+W）、R 施放技能。輕按 D 或 Shift+D 召喚技，長按 D 向右。F 恢復，B 回城，G 裝備。電腦寬螢幕按 C 開關屬性面板。',
            'WASD or right-click to move, right-click a target to attack. Space attacks, X last-hits, V pushes. Q, E (or Shift+W), R cast skills. Tap D or use Shift+D to cast your spell. Hold D to move right. F heals, B recalls, G uses an item. C toggles stats on wide desktop screens.',
            'WASD 或右键移动，右键指定敌人。空格键普攻，X 补刀，V 推塔。Q、E（或 Shift+W）、R 施放技能。轻按 D 或 Shift+D 召唤技，长按 D 向右。F 恢复，B 回城，G 装备。电脑宽屏按 C 开关属性面板。',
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
          'Joy-Con · Nintendo Switch',
          t(
            '配對後按一下按鍵。選單用左搖桿移動、右搖桿捲動，A 選擇、B 返回、左右調整、L/R 切分頁。在大廳按 L/R 換英雄，或選中中央頭像後按左右。對戰時 ZR 或 A 普攻，Y 補刀，X 推塔，按住 R、L、ZL 瞄準，放開施放，B 取消。− 和 L3 快買，+ 開商店，R3 查戰績與設定。商店內用 L/R 切分類，A 買賣、X 預購、Y 裝備欄、B 返回。單支請橫握，選手把圖示看按鍵表或校準 ABXY。',
            'After pairing, press and release a button. In menus, move with the left stick, scroll with the right, select with A and go back with B. Left/right adjusts values. L/R switches tabs. On Home, use L/R to change heroes or press left or right with the center portrait selected. In battle, ZR or A attacks, Y last-hits and X pushes. Hold R, L or ZL to aim, release to cast or cancel with B. Use − and L3 for quick buys, + for the shop and R3 for scores and settings. In the shop, L/R changes categories, A trades, X pre-orders, Y selects inventory and B closes. Hold a single half sideways. Open the controller badge to check the layout or calibrate ABXY.',
            '配对后按一下按键。菜单用左摇杆移动、右摇杆滚动，A 选择、B 返回、左右调整、L/R 切分页。在大厅按 L/R 换英雄，或选中中央头像后按左右。对战时 ZR 或 A 普攻，Y 补刀，X 推塔，按住 R、L、ZL 瞄准，松开施放，B 取消。− 和 L3 快买，+ 开商店，R3 查战绩与设置。商店内用 L/R 切分类，A 买卖、X 预购、Y 装备栏、B 返回。单支请横握，选手柄图标看按键表或校准 ABXY。',
          ),
        ],
        [
          t('隊伍訊號', 'Team signals', '队伍信号'),
          t(
            '輕點小地圖標記位置。點右側訊號或按 P 傳送快訊，指揮附近的電腦隊友集合、撤退或進攻野區首領。',
            'Tap the minimap to mark a spot. Tap the signal bubble or press P to chat or direct nearby bots to gather, retreat or take a boss.',
            '轻点小地图标记位置。点右侧信号或按 P 发送快讯，指挥附近的电脑队友集合、撤退或进攻野区首领。',
          ),
        ],
        [
          t('表情輪盤', 'Emote Wheel', '表情轮盘'),
          t(
            '點選表情鍵後挑一張貼圖，或按住滑向貼圖再放開。鍵盤按 T 再按 1–4。在設定的「操作」分頁更換貼圖或關閉自動表情。看得見你的對手也看得見貼圖。',
            'Tap the emote button and choose a sticker, or hold and flick to it. Press T then 1–4 on a keyboard. Edit slots and auto-emotes in Settings → Controls. Rivals can see stickers while they can see you.',
            '点选表情键后挑一张贴图，或按住滑向贴图再松开。键盘按 T 再按 1–4。在设置的“操作”分页更换贴图或关闭自动表情。看得见你的对手也看得见贴图。',
          ),
        ],
        [
          t('單中大亂鬥', 'ARAM', '单中大乱斗'),
          t(
            '每人兩次重抽，隊伍可自由交換候補英雄。離開泉水後，陣亡或重生時才能買賣。無法回城，泉水不回血。靠近發光的神壇，和附近隊友一起回復生命與魔力。八分鐘後，每波都有先鋒。',
            'Each player gets two rerolls. Swap freely with your team bench. After leaving base, trade again when dead or freshly respawned. No recall or fountain healing. Take a glowing shrine to restore health and mana to nearby teammates and yourself. Vanguards join each wave after eight minutes.',
            '每人两次重抽，队伍可自由交换候补英雄。离开泉水后，阵亡或重生时才能买卖。无法回城，泉水不回血。靠近发光的神坛，和附近队友一起回复生命与法力。八分钟后，每波都有先锋。',
          ),
        ],
        [
          t('抽強化', 'Draw augments', '抽强化'),
          t(
            '大亂鬥 3、7、11、15 級各抽一次。點「抽強化」、按 U 或方向鍵左展開。左右選牌，A 確認、B 收起，也可按 1、2、3 選牌。每局可重抽整手牌兩次，按 4 或從第一張向左選「重抽」。開局、陣亡時和剛重生時會自動展開新牌。重生不會打斷選牌，手動收起也會保留。',
            'In ARAM, draw at levels 3, 7, 11 and 15. Tap Draw, press U or use D-pad Left. Choose with 1, 2 or 3. On Switch, move left or right, press A to pick or B to fold. Reroll the whole hand twice per match with 4 or move left from the first card to Reroll. Cards open at the start, on death and for new draws just after respawn. Respawning keeps your hand open or folded as you left it.',
            '大乱斗 3、7、11、15 级各抽一次。点「抽强化」、按 U 或方向键左展开。左右选牌，A 确认、B 收起，也可按 1、2、3 选牌。每局可重抽整手牌两次，按 4 或从第一张向左选「重抽」。开局、阵亡时和刚重生时会自动展开新牌。重生不会打断选牌，手动收起也会保留。',
          ),
        ],
        [
          t('野區與推進', 'Jungle & siege', '野区与推进'),
          t(
            '紅爸爸讓普攻灼燒減速，藍爸爸加快回魔與冷卻。暴君強化全隊，主宰派出三路先鋒。經典峽谷 12 分後每波多一輛推車兵。單挑 6 分 30 秒後，搶下中央金色符文可召喚一波先鋒。',
            'Red adds burn and slow. Blue recovers mana and shortens cooldowns. Tyrant buffs the team. Overlord sends vanguards down all three lanes. Classic Canyon waves gain a siege cart after 12m. In duels, take the golden center rune after 6m 30s to call a vanguard.',
            '红爸爸让普攻灼烧减速，蓝爸爸加快回魔与冷却。暴君强化全队，主宰派出三路先锋。经典峡谷 12 分后每波多一辆推车兵。单挑 6 分 30 秒后，抢下中央金色符文可召唤一波先锋。',
          ),
        ],
        [
          t('情報與補給', 'Vision & gear', '情报与补给'),
          t(
            '拖曳小地圖查看戰況。草叢可隱蔽，靠近就會被看見。地圖下方可一按買裝。商店可預購兩件，經典峽谷與單挑可邊走邊買，點上方比分查看雙方裝備。',
            'Drag the map to peek. Brush hides you until enemies approach. Reserve two items in the shop. In Classic Canyon and Duel, buy on the move below the minimap. Tap the score to inspect both teams.',
            '拖动小地图查看战况。草丛可隐蔽，靠近就会被看见。地图下方可一按买装。商店可预购两件，经典峡谷与单挑可边走边买，点上方比分查看双方装备。',
          ),
        ],
      ]
        .map(([name, body]) => `<article><h3>${name}</h3><p>${body}</p></article>`)
        .join('') +
      '</div>',
  )
}
