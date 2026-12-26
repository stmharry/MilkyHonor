import type { Frame, GameEvent, Lang, Words } from '../sim/types.ts'
import { tx } from '../i18n.ts'

export const rivalry: Words[] = [
  ['這兩位今晚還坐同桌嗎？', 'Are those two still sitting together tonight?', '这两位今晚还坐一桌吗？'],
  ['別看隔壁，先看小地圖！', 'Eyes on the map, not your friend!', '先看小地图，别看隔壁！'],
  ['回放請傳群組。', 'Send that replay to the group chat.', '回放记得发群里。'],
  ['交情再好，塔下也不讓。', 'Friends off the field. Rivals under the tower!', '交情再好，塔下也不让。'],
  ['等一下，先讓當事人解釋！', 'Wait! Let’s hear both sides of this one.', '等等，给当事人个解释的机会！'],
  ['現場誰笑得最大聲？', 'Who’s laughing the loudest in the room?', '现场谁笑得最大声？'],
  ['現在換誰要約下一局？', 'Who’s asking for a rematch now?', '现在换谁约下一局了？'],
  ['這個畫面，明天還會被提起。', 'Someone’s bringing this up tomorrow.', '这画面，明天还得再提一遍。'],
]
export const revenge: Words[] = [
  ['上一筆，還清了！', 'Payback, delivered!', '上回那笔，两清了！'],
  ['剛才那一箭，記得可清楚了！', 'That last death was personal!', '上回那一下，可没忘！'],
  ['又碰面了，這次倒的是另一邊！', 'Same two, different ending!', '又碰面了，这次换人倒下！'],
  ['還記得上次誰送誰回家嗎？', 'Remember who got the last laugh before?', '还记得上次谁送谁回家吗？'],
  ['等一下，這劇本反過來了！', 'Hang on, they’ve flipped the script!', '等一下，这剧本反过来了！'],
  ['復仇來得正是時候！', 'A sweet moment for revenge!', '复仇的时机刚刚好！'],
  ['被抓那次，這下有交代了。', 'There’s the answer to that last takedown.', '上回被逮，这下还回去了。'],
  ['冤家路窄，結果反著寫。', 'Old rivals, roles reversed.', '冤家路窄，这回反着写。'],
]
export const baseAlarm: Words[] = [
  ['能跟著兵線一波結束嗎？', 'Can they end it with the wave?', '能跟着兵线一波推完吗？'],
  ['先看守方，誰還能清線？', 'Who can still clear for the defense?', '先看防守方，谁还能清线？'],
  ['水晶前，現在少了一道門！', 'One less gate in front of that crystal!', '水晶前，现在少了一道门！'],
  ['最後那段路，誰敢走？', 'Who dares to cover that last stretch?', '最后那段路，谁敢走？'],
  ['別追人了，盯住水晶！', 'Forget the chase. Eyes on the crystal!', '别追人了，盯住水晶！'],
  ['基地的門鈴被拆了！', 'They took the front door off its hinges!', '基地的门铃都拆了！'],
]
export const tight: Words[] = [
  ['這時候誰先交保命招？', 'Who spends a lifeline first?', '这时候谁先交保命技能？'],
  ['等一下，還真猜不出誰會贏！', 'Hold on. Which way does this go?', '等等，还真猜不出谁会赢！'],
  ['差距這麼小，一次走位就夠了。', 'One step too far could decide it.', '差距这么小，一次走位就够了。'],
  ['先把兵線送過去，別急著開。', 'Get the wave moving before committing.', '先把兵线送过去，别急着开。'],
  ['說要早點睡的，坐回去！', 'Bedtime? Sit back down!', '说要早点睡的，坐回去！'],
  ['這場連導播都不敢眨眼！', 'Even the director won’t blink now!', '这局连导播都不敢眨眼！'],
  ['見面先數人，再看血條。', 'Count heads before checking health bars.', '碰面先数人，再看血条。'],
  ['先搶視野，下一步才好走。', 'Get vision before the next move.', '先抢视野，下一步才好走。'],
]
export const perfect: Words[] = [
  ['沒送過一次，這位置怎麼站的？', 'Where do you stand to stay that safe?', '一次没倒，这位置怎么站的？'],
  ['誰能開出第一張死亡通知？', 'Who can finally make that death counter move?', '谁能让这阵亡数破零？'],
  ['一個人扛著不敗紀錄！', 'That spotless record is on the line!', '一个人扛着不败纪录！'],
  ['活著，才能一直打輸出。', 'Staying alive keeps that damage rolling.', '活着，才能一直打输出。'],
  [
    '復活鍵長什麼樣，還記得嗎？',
    'Remember what the respawn timer looks like?',
    '复活倒计时长什么样，还记得吗？',
  ],
]

// Built exclusively from the visible prefix of the spectator timeline. A
// late viewer and the live desk therefore agree on who owed whom a kill.
export class Rivalries {
  private owes = new Map<number, number>()
  private meetings = new Map<string, number>()

  note(f: Frame, e: GameEvent) {
    const a = f.roster.find((u) => u.id === e.source)
    const b = f.roster.find((u) => u.id === e.target)
    if (!b) return {}
    if (!a || a.team === b.team) {
      this.owes.delete(b.id)
      return {}
    }
    const payback = this.owes.get(a.id) === b.id
    if (payback) this.owes.delete(a.id)
    this.owes.set(b.id, a.id)
    const key = [Math.min(a.id, b.id), Math.max(a.id, b.id)].join('/')
    const together = e.rivalry ?? (!a.bot && !b.bot)
    const count = (this.meetings.get(key) ?? 0) + Number(together)
    if (together) this.meetings.set(key, count)
    return { payback, together, count }
  }
}

export function photoFinish(l: Lang, f: Frame, goldGap: number) {
  if (f.time < 240) return
  const [a, b] = f.kills
  const scores = Math.abs(a - b) <= 1 && a + b > 0
  const even = goldGap <= (f.mode === 'duel' ? 150 : 400)
  if (!scores && !even) return
  const title = tx(l, '勝負未定', 'Too close to call', '胜负未定')
  const score = tx(l, `擊殺 ${a} 比 ${b}。`, `Kills, ${a} to ${b}.`, `击杀 ${a} 比 ${b}。`)
  const gold = goldGap
    ? tx(l, `雙方只差 ${goldGap} 金！`, `Only ${goldGap} gold apart!`, `双方只差 ${goldGap} 金！`)
    : tx(l, '兩隊的經濟完全持平！', 'The teams are dead even on gold!', '两队经济完全持平！')
  return { title, body: [scores ? score : '', even ? gold : ''].filter(Boolean).join(l === 'en' ? ' ' : '') }
}
