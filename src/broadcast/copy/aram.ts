import { tx } from '../../i18n.ts'
import { ARAM_FIRST_SHRINE, ARAM_SHRINE_COOLDOWN, ARAM_WAVE, openingGate } from '../../sim/rules.ts'
import type { Lang, Words } from '../../sim/types.ts'

export const openings: Words[] = [
  [
    `第 ${openingGate('aram')} 秒開閘，十人同走中路。花園橋上誰先出手？`,
    `Gates open at ${openingGate('aram')} seconds. Ten heroes, one lane. Who strikes first on the garden bridge?`,
    `第 ${openingGate('aram')} 秒开闸，十人同走中路。花园桥上谁先出手？`,
  ],
  [
    '兩座塔守一顆水晶，五人得一起過橋。',
    'Two towers guard each crystal. It takes five to cross this bridge.',
    '两座塔守一颗水晶，五人得一起过桥。',
  ],
  [
    `開局第 ${ARAM_FIRST_SHRINE} 秒，橋上四座治療神壇亮起。誰先卡位？`,
    `Four healing shrines light up at ${ARAM_FIRST_SHRINE} seconds. Who gets there first?`,
    `开局第 ${ARAM_FIRST_SHRINE} 秒，桥上四座治疗神坛亮起。谁先卡位？`,
  ],
  ['十個人上橋，誰站第一排？', 'Ten on the bridge. Who takes point?', '十个人上桥，谁站第一排？'],
  ['橋上沒有回城鍵，第一波別換太多血。', 'No recall on this bridge. Those early trades matter.', '桥上不能回城，第一波别换太多血。'],
  ['十位奶伴，一條中路。先說好，誰探草？', 'Ten Milkmates, one lane. Who’s checking the brush?', '十位奶伴，一条中路。先说好，谁探草？'],
]

export const tactics: Words[] = [
  [
    '橋邊的草叢能藏人，探草的技能留好了。',
    'Save a spell to check the brush along the bridge.',
    '桥边的草丛能藏人，探草的技能留好了。',
  ],
  [
    '出門就不能買裝了，陣亡時才有下一次機會。',
    'Once you leave spawn, your next chance to buy comes on death.',
    '出门就不能买装备了，阵亡时才有下一次机会。',
  ],
  [
    '這裡不能回城，泉水也不會額外回血。每次換血都得算清楚。',
    'No recall or bonus fountain healing here. Every trade counts.',
    '这里不能回城，泉水也不会额外回血。每次换血都得算清楚。',
  ],
  [
    '先讓受傷的隊友靠過來，再踩綠色神壇。',
    'Let wounded allies get close before taking the green shrine.',
    '先让受伤的队友靠过来，再踩绿色神坛。',
  ],
  [
    '中路這麼窄，前後排錯開一點，別一起吃招。',
    'Stagger the front and back lines. One spell can cover half the bridge.',
    '中路这么窄，前后排错开一点，别一起吃技能。',
  ],
  [
    '前排要往前衝，先看後排跟不跟得上。',
    'Before diving in, check how far the backline can reach.',
    '前排要往前冲，先看后排跟不跟得上。',
  ],
  [
    '橋上追得越深，離下一波援兵就越遠。',
    'Every step in pursuit leaves reinforcements a step farther away.',
    '桥上追得越深，离下一波援兵就越远。',
  ],
  [
    '躲過第一輪技能，才有空間往橋中央走。',
    'Dodge that first volley to make room in the middle of the bridge.',
    '躲过第一轮技能，才有空间往桥中央走。',
  ],
  ['神壇快亮時叫上奶伴，一起站進綠圈。', 'Call your partner over as the shrine lights up. Share the green circle.', '神坛快亮时叫上奶伴，一起站进绿圈。'],
]

export const contests: Words[] = [
  [
    '兩隊都靠近綠色神壇了，誰能先補到血？',
    'Both teams are closing on the green shrine. Who gets the heal?',
    '两队都靠近绿色神坛了，谁能先补到血？',
  ],
  [
    '神壇亮著，兩邊都在旁邊。能把對手逼開嗎？',
    'The shrine is up and both sides are in reach. Can they force a retreat?',
    '神坛亮着，两边都在旁边。能把对手逼开吗？',
  ],
  [
    '兩邊都想搶這口治療，小心神壇上的控場。',
    'Both sides want that heal. Watch for a stun right on the shrine.',
    '两边都想抢这口治疗，小心神坛上的控制。',
  ],
]

export function pickup(l: Lang, who: string, variant: number) {
  switch (variant) {
    case 0:
      return tx(
        l,
        `${who}啟動綠色神壇，附近的隊友也能回血。`,
        `${who} claims the green shrine. Nearby allies share the heal.`,
        `${who}激活绿色神坛，附近的队友也能回血。`,
      )
    case 1:
      return tx(
        l,
        `${who}拿到治療，這座神壇要等 ${ARAM_SHRINE_COOLDOWN} 秒才會再亮。`,
        `${who} takes the heal. That shrine recharges in ${ARAM_SHRINE_COOLDOWN} seconds.`,
        `${who}拿到治疗，这座神坛要等 ${ARAM_SHRINE_COOLDOWN} 秒才会再亮。`,
      )
    default:
      return tx(
        l,
        `${who}收下治療神壇，這回能多撐一輪嗎？`,
        `${who} gets the shrine. Enough healing to survive another volley?`,
        `${who}收下治疗神坛，这回能多撑一轮吗？`,
      )
  }
}

export const waves: Words[] = [
  [
    `中路每 ${ARAM_WAVE} 秒一波，清得慢就要接兩波了。`,
    `A wave every ${ARAM_WAVE} seconds. Clear too slowly and they stack up.`,
    `中路每 ${ARAM_WAVE} 秒一波，清得慢就要接两波了。`,
  ],
  [
    '小兵上橋，誰來掩護這波推進？',
    'Minions on the bridge. Who escorts the push?',
    '小兵上桥，谁来掩护这波推进？',
  ],
  [
    '兩波兵在橋上碰頭，先清完就能往前站。',
    'When the waves meet, the faster clear earns room to advance.',
    '两波兵在桥上碰头，先清完就能往前站。',
  ],
  [
    '清兵還是留招打團？中路就要交手了。',
    'Spend spells on the wave or save them for the brawl?',
    '清兵还是留技能打团？中路就要交手了。',
  ],
  ['橋上小兵往前走，後排也跟得上嗎？', 'The wave is moving. Can the backline keep up?', '桥上小兵往前走，后排跟得上吗？'],
]

export const brawls: Words[] = [
  [
    '橋面擠滿了，誰能護住後排？',
    'Crowded bridge. Who can protect the backline?',
    '桥面挤满了，谁能护住后排？',
  ],
  [
    '中路打成一團，盯緊第一個交閃現的人。',
    'Brawl in mid. Watch who burns Flash first.',
    '中路打成一团，盯紧第一个交闪现的人。',
  ],
  [
    '橋上這一團，控場能接上嗎？',
    'Can they chain their stuns in this bridge fight?',
    '桥上这一团，控制能接上吗？',
  ],
  [
    '這團要是拉開，誰還有技能追？',
    'If the fight breaks up, who has a spell left to chase?',
    '这团要是拉开，谁还有技能追？',
  ],
  ['這一團，誰還有空看神壇？', 'In all that, who’s watching the shrines?', '打成一团，谁还有空看神坛？'],
  ['橋就這麼寬，躲過第一招還有下一招。', 'Only so much room to dodge on this bridge.', '桥就这么宽，躲过第一招还有下一招。'],
]

export const sieges: Words[] = [
  [
    '先清兵，別讓對手再多拆一下。',
    'Clear the wave before they land another hit.',
    '先清兵，别让对手再多拆一下。',
  ],
  ['橋上沒地方讓了，能守下來嗎？', 'Running out of bridge. Can they hold?', '桥上没地方让了，能守下来吗？'],
  ['要守塔，就得有人往前站。', 'Someone has to step up to save that tower.', '要守塔，就得有人往前站。'],
  ['清兵的人要是倒了，這座塔就難守了。', 'If they lose their wave clear, they could lose this tower.', '清线的人要是倒了，这座塔就难守了。'],
]

export const aces: Words[] = [
  ['先看兵線，再看誰能拆塔。', 'Check the wave. Who can hit the tower?', '先看兵线，再看谁能拆塔。'],
  ['橋上空了，留給小兵帶路。', 'Clear bridge. Let the wave go first.', '桥上空了，让小兵带路。'],
  ['橋上守軍全倒。兵線到哪了？', 'The defense is down. Where’s the wave?', '桥上守军全倒。兵线到哪了？'],
  ['五個人都在讀秒，能推多遠？', 'Five respawn timers. How far can they push?', '五个人都在读秒，能推多远？'],
  ['先看誰最快能回到橋上。', 'Who can get back to the bridge first?', '先看谁最快能回到桥上。'],
  ['五個人同時買裝，還挺難得。', 'A rare chance to shop as a team.', '五个人一起买装备，还挺难得。'],
]

export const picks: Words[] = [
  ['橋上少一人，還要接團嗎？', 'One down on the bridge. Keep fighting?', '桥上少一人，还要接团吗？'],
  ['復活以後，趕路也要時間。', 'Respawning is only half the trip back.', '复活以后，赶路也要时间。'],
  ['先數還能打的，再決定追多遠。', 'Count the survivors before chasing.', '先数还能打的，再决定追多远。'],
  ['能把這一分換成推進的空間嗎？', 'Can they turn that kill into a push?', '能把这一分换成推进的空间吗？'],
  ['想追也得先看神壇亮了沒。', 'Check the shrines before chasing.', '想追也得先看神坛亮没亮。'],
  ['小兵過橋了沒？', 'Has the wave crossed the bridge yet?', '小兵过桥了没？'],
  ['這一倒，總算能補裝了。', 'At least the shop is open now.', '这一倒，总算能补装备了。'],
  ['先別急著追，草叢裡有人嗎？', 'Before chasing, who’s checked the brush?', '先别急着追，草丛里有人吗？'],
  ['這時候倒，最怕隊友還想追。', 'Tough time to go down if the chase continues.', '这时候倒，最怕队友还想追。'],
  ['等人到齊再打，橋又不會跑。', 'Regroup. The bridge isn’t going anywhere.', '等人齐了再打，桥又不会跑。'],
  ['這段路，等隊友一起走吧。', 'Give the others time to catch up.', '这段路，等队友一起走吧。'],
  ['橋上少一位奶伴，剩下的別走散。', 'One partner down. Stick together on the bridge.', '桥上少一位奶伴，剩下的别走散。'],
]

export const lead: Words[] = [
  [
    '出門後金幣花不掉，還得看身上的裝備。',
    'Gold stays unspent out on the bridge. Check the items.',
    '出门后金币花不掉，还得看身上的装备。',
  ],
  [
    '經濟超前，能搶下橋中央嗎？',
    'Ahead on gold. Can they take the center of the bridge?',
    '经济超前，能抢下桥中央吗？',
  ],
  [
    '等兩邊補過裝，再看這波團怎麼打。',
    'Watch the next fight once both sides upgrade.',
    '等两边补过装备，再看这波团怎么打。',
  ],
  ['領先的是金幣，還得看血量。', 'Ahead on gold, but how are the health bars?', '领先的是金币，还得看血量。'],
  ['再看裝備，這筆錢花了多少？', 'Check the items. How much did they spend?', '再看装备，这笔钱花了多少？'],
  ['錢帶上橋，商店可沒跟著來。', 'The gold travels. The shop stays home.', '钱带上桥了，商店可没跟来。'],
]
