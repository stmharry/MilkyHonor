import { tr } from '../../i18n.ts'
import type { Lang, Words } from '../../sim/types.ts'
import type { Rotation } from '../rotation.ts'
import type { BoothStyle, VoiceClause } from '../types.ts'
import { joinClauses, readClauses } from '../voice-line.ts'
import type { Beat } from './booth.ts'

// Keep the fallback and the subtitled turn identical to the two spoken beats.
// If an unusually long credit leaves no room for a setup, keep the credit.
function take(lang: Lang, first: VoiceClause, second: VoiceClause) {
  const clauses = readClauses(lang, [first, second])
  if (clauses) return { clauses, text: joinClauses(lang, clauses) }
}

const setups: Partial<Record<Beat, Words[]>> = {
  steal: [
    ['先別報隊名。', 'Don’t call it yet.', '先别报队名。'],
    ['盯緊龍坑。', 'Eyes on the pit.', '盯紧龙坑。'],
    ['這一下，別眨眼。', 'Don’t blink on this one.', '这一下，别眨眼。'],
  ],
  shutdown: [
    ['還能再殺一個嗎？', 'One more for the streak?', '还能再拿一个人头吗？'],
    ['誰敢去斷這串連殺？', 'Who can stop that run?', '谁敢去断这波连杀？'],
  ],
  comeback: [
    ['還記得差了多少嗎？', 'Remember that gap?', '还记得差了多少吗？'],
    ['我都準備說平手了。', 'I was about to call it even.', '我都准备说打平了。'],
  ],
}
const hats: Words[] = [
  ['橋上不限高。', 'Good thing there’s no roof.', '桥上不限高。'],
  ['上面風大嗎？', 'Windy up there?', '上面风大吗？'],
  ['合照得直著拍。', 'Portrait mode for the family photo.', '合影得竖着拍。'],
]

// The whole headline is one beat, even with multiple medals or a question
// inside a player name. Only the booth can grant a full-volume payoff.
export function featureTake(lang: Lang, rotation: Rotation, beat: Beat, fact: VoiceClause) {
  if (beat === 'hats')
    return take(lang, fact, { text: tr(lang, rotation.pick(hats, 41)), mood: 'dry', cue: 'deadpan' })
  const pool = setups[beat]
  if (!pool) return
  const high = fact.mood === 'hype' || fact.mood === 'shock'
  const setup: VoiceClause = {
    text: tr(lang, rotation.pick(pool, 53)),
    mood: high ? 'tense' : 'calm',
    cue: 'whisper',
  }
  return take(lang, setup, high ? { ...fact, cue: beat === 'shutdown' ? 'gasp' : 'cheer' } : fact)
}

export function soloTake(
  lang: Lang,
  style: BoothStyle,
  fact: VoiceClause,
  aside: string,
  asideFirst: boolean,
) {
  if (style !== 'deadpan' && style !== 'storyteller') return
  const line: VoiceClause =
    style === 'deadpan'
      ? { text: aside, mood: 'dry', cue: 'deadpan' }
      : { text: aside, mood: 'calm', cue: 'whisper' }
  return asideFirst ? take(lang, line, fact) : take(lang, fact, line)
}

type Exchange = [setup: Words, payoff: Words]
const deadpan: Partial<Record<Beat, Exchange[]>> = {
  open: [
    [
      ['我很公平。', 'I’m impartial.', '我很公平。'],
      ['兩邊我都笑。', 'I’ll laugh at both teams.', '两边我都笑。'],
    ],
    [
      ['先說好，', 'One house rule.', '先说好，'],
      ['輸了也要回家吃飯。', 'Losers still come to dinner.', '输了也得回家吃饭。'],
    ],
    [
      ['這場我站哪邊？', 'Whose side am I on?', '这局我站哪边？'],
      ['塔後面。', 'Behind the tower.', '塔后面。'],
    ],
  ],
  kill: [
    [
      ['回城要按幾下？', 'How many taps to recall?', '回城要按几下？'],
      ['這次不用按。', 'None this time.', '这次不用按。'],
    ],
    [
      ['剛才還在算傷害。', 'We were counting hits.', '刚才还在算伤害。'],
      ['現在改數秒。', 'Now we’re counting seconds.', '现在改数秒。'],
    ],
  ],
  quiet: [
    [
      ['我知道誰會先上。', 'I know who goes in first.', '我知道谁会先上。'],
      ['小兵。', 'The minions.', '小兵。'],
    ],
    [
      ['探草要花多少？', 'Cost of a brush check?', '探草要花多少？'],
      ['看你有多少血。', 'How much health have you got?', '看你有多少血。'],
    ],
  ],
  end: [
    [
      ['比賽結束。', 'Game over.', '比赛结束。'],
      ['家族群組先靜音。', 'Mute the family chat.', '家族群先静音。'],
    ],
  ],
}
const storyteller: Partial<Record<Beat, Exchange[]>> = {
  open: [
    [
      ['平常並肩走。', 'Usually they walk side by side.', '平时并肩走。'],
      ['今天，迎面撞上。', 'Today they meet head-on.', '今天，迎面撞上。'],
    ],
    [
      ['先記住第一個探草的人。', 'Watch who checks the brush.', '记住第一个探草的人。'],
      ['下次還敢嗎？', 'Will they do it twice?', '下次还敢吗？'],
    ],
    [
      ['坐在同一桌吃飯的人，', 'They share a dinner table.', '坐在一桌吃饭的人，'],
      ['最知道怎麼騙你出招。', 'They know every bluff.', '最懂怎么骗你交技能。'],
    ],
  ],
  kill: [
    [
      ['記住這個地方。', 'Remember this spot.', '记住这个地方。'],
      ['下次，誰在等誰？', 'Who’ll be waiting here next time?', '下次，谁在等谁？'],
    ],
    [
      ['等復活的這幾秒，', 'A few seconds to respawn.', '等复活这几秒，'],
      ['夠把那一下想好幾遍。', 'Plenty of time to relive it.', '够把那一下想好几遍。'],
    ],
  ],
  quiet: [
    [
      ['先看看這波小兵。', 'Watch this wave.', '先看看这波小兵。'],
      ['有幾個能走到水晶？', 'How many make it to the crystal?', '有几个能走到水晶？'],
    ],
    [
      ['家裡人都認得你的走位。', 'Family knows your footwork.', '家里人都认得你的走位。'],
      ['那，反著走呢？', 'What if you fake them out?', '那，反着走呢？'],
    ],
  ],
  end: [
    [
      ['回家的路上，', 'On the way home,', '回家的路上，'],
      ['這一局還要再打好幾遍。', 'they’ll play this one all over again.', '这局还得再打好几遍。'],
    ],
  ],
}

export function styleReply(lang: Lang, style: BoothStyle, beat: Beat, index: number) {
  const pool = style === 'deadpan' ? deadpan[beat] : style === 'storyteller' ? storyteller[beat] : undefined
  if (!pool) return
  // Sample a two-beat answer at the opening and occasionally between plays.
  // The longer kill and lull rotations keep their other short replies.
  if (beat !== 'open' && index % 3 !== 0) return
  const [setup, payoff] = pool[(beat === 'open' ? index : index / 3) % pool.length]
  const dry = style === 'deadpan'
  const first: VoiceClause = dry
    ? { text: tr(lang, setup), mood: 'analytic' }
    : { text: tr(lang, setup), mood: 'calm', cue: 'whisper' }
  const last: VoiceClause = dry
    ? { text: tr(lang, payoff), mood: 'dry', cue: 'deadpan' }
    : { text: tr(lang, payoff), mood: 'playful', cue: 'amused' }
  const turn = take(lang, first, last)
  if (turn) return { ...turn, mood: last.mood }
}
