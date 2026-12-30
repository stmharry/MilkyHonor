import { tr, tx } from '../i18n.ts'
import type { Lang, Words } from '../sim/types.ts'
import { Rotation } from './rotation.ts'
import type { BroadcastState, Callout, Speaker } from './types.ts'
import { scriptSalt } from './variety.ts'

type Caption = { call: Callout; speaker: Speaker; badge: string; text: string }

// Queued calls can already be in the ticker while an earlier exchange is
// playing. Between sentences keep the last turn until the next call arrives.
export function onAir(
  lang: Lang,
  calls: readonly Callout[],
  floor: BroadcastState['floor'],
  previous?: Caption,
): Caption | undefined {
  const latest = calls.at(-1)
  if (!latest) return
  const call = floor && floor.id !== latest.id ? calls.find((item) => item.id === floor.id) ?? latest : latest
  const active = floor?.id === call.id ? call.turns?.[floor.index] : undefined
  const live = floor?.id === call.id ? floor.text : undefined
  if (previous?.call === call && !live && (!active || active.speaker !== floor?.speaker)) return previous
  const turn = active && active.speaker === floor?.speaker ? active : call.turns?.[0]
  const speaker = live ? 'lead' : turn?.speaker ?? 'lead'
  const text = live ?? turn?.text ?? call.spoken ?? call.body
  const badge = speaker === 'lead'
    ? tx(lang, '主播', 'Play-by-Play', '解说')
    : tx(lang, '賽評', 'Analyst', '评述')
  return { call, speaker, badge, text }
}

// Stable arrays give each topic its own shuffled bag. Substitute only after
// selecting a line so a different player or score cannot reset the rotation.
export const openings: Record<
  'gold' | 'kda' | 'wave' | 'epic' | 'siege' | 'pressure' | 'towers' | 'pit',
  Words[]
> = {
  gold: [
    ['翻開帳本，{team}領先{gap}。', 'On the books, {team} leads by {gap}.', '翻开账本，{team}领先{gap}。'],
    [
      '看看{a}的口袋，這局已經賺了{sum}！',
      'Look at {a}’s haul! {sum} earned so far.',
      '看看{a}的口袋，这局已经赚了{sum}！',
    ],
    [
      '兩邊差了{gap}，{team}比較有錢。',
      'A gap of {gap} in favor of {team}.',
      '两边差了{gap}，{team}更有钱。',
    ],
    [
      '誰最會發育？{a}已經賺了{sum}！',
      'Who’s leading in gold? {a} with {sum} earned!',
      '谁最会发育？{a}已经赚了{sum}！',
    ],
    [
      '看一下裝備差，{team}經濟領先{gap}。',
      'Compare the builds. {team} leads by {gap}.',
      '看看装备差距，{team}经济领先{gap}。',
    ],
    [
      '發育榜的第一名，{a}，收入來到{sum}。',
      'Top of the earnings board, {a} with {sum}.',
      '发育榜的第一名，{a}，收入来到{sum}。',
    ],
    [
      '{team}領先{gap}，要找人打架了嗎？',
      '{team} leads by {gap}. Time to pick a fight?',
      '{team}领先{gap}，要找人打架了吗？',
    ],
    [
      '零錢湊一湊，{a}這場賺了{sum}！',
      'It all adds up! {a} has earned {sum}.',
      '零钱凑一凑，{a}这场赚了{sum}！',
    ],
    [
      '下一件大裝誰先出？{team}領先{gap}。',
      'Who finishes their next item first? {team} leads by {gap}.',
      '下一件大装谁先出？{team}领先{gap}。',
    ],
    [
      '算一算，收入最高的{a}已經有{sum}進帳。',
      'The biggest earner so far is {a}, on {sum}.',
      '算一算，收入最高的{a}已经有{sum}进账。',
    ],
  ],
  kda: [
    [
      '參戰最勤快的{a}，{k}殺{s}助攻！',
      'Right in the action, {a} with {kills} and {assists}!',
      '参战最勤快的{a}，{k}杀{s}助攻！',
    ],
    [
      '這張成績單給{a}，參與了{n}次擊殺。',
      'Give {a} credit for {plays} so far.',
      '这张成绩单给{a}，参与了{n}次击杀。',
    ],
    [
      '鏡頭跟一下{a}，已經參與{n}次擊殺了！',
      'Camera on {a}, involved in {plays} already!',
      '镜头跟一下{a}，已经参与{n}次击杀了！',
    ],
    [
      '來看{a}的戰績，{k}殺、{s}助攻、倒下{d}次。',
      'Checking in on {a}. {kills}, {assists}, {deaths}.',
      '来看{a}的战绩，{k}杀、{s}助攻、倒下{d}次。',
    ],
    [
      '哪位最忙？{a}，擊殺加助攻有{n}次！',
      'Who’s been busy? {a} has a hand in {plays}!',
      '哪位最忙？{a}，击杀加助攻有{n}次！',
    ],
    [
      '擊殺榜和助攻榜一起看，{a}交出{k}殺{s}助攻。',
      'Putting both columns together, {a} has {kills} and {assists}.',
      '击杀榜和助攻榜一起看，{a}交出{k}杀{s}助攻。',
    ],
    [
      '這局的節奏看{a}，有{n}次擊殺跟他有關。',
      'Keeping the pace up, {a} has helped secure {plays}.',
      '这局的节奏看{a}，有{n}次击杀跟他有关。',
    ],
    [
      '記住這個名字，{a}！參與擊殺{n}次。',
      'Remember the name! {a}, part of {plays}.',
      '记住这个名字，{a}！参与击杀{n}次。',
    ],
    [
      '導播把數字拉出來了，{a}是{k}殺{s}助攻！',
      'Here come the stats! {a} on {kills} and {assists}.',
      '导播把数字拉出来了，{a}是{k}杀{s}助攻！',
    ],
    [
      '來點個名，{a}的參與擊殺數來到了{n}。',
      'A shout for {a}, now involved in {plays}.',
      '来点个名，{a}的参与击杀数来到了{n}。',
    ],
  ],
  wave: [
    ['新一批小兵出門了。', 'Fresh minions are on the move.', '新一批小兵出门了。'],
    ['兵線出發，誰來接？', 'The wave is out. Who wants it?', '兵线出发，谁来接？'],
    ['注意小地圖，援兵來啦！', 'Eyes on the map, reinforcements are coming!', '注意小地图，援兵来啦！'],
    ['第{n}波，兩邊同時出發。', 'Wave {n} leaves both bases.', '第{n}波，两边同时出发。'],
    ['小腳步又響起來了！', 'Hear those little footsteps?', '小脚步又响起来了！'],
    ['補兵時間又到了。', 'Time for another round of last hits.', '补兵时间又到了。'],
    ['換班了，下一隊小兵上場。', 'Shift change! Here comes the next wave.', '换班了，下一队小兵上场。'],
    ['數到第{n}波了，跟上隊伍！', 'That makes {n} waves. Fall in!', '数到第{n}波了，跟上队伍！'],
  ],
  epic: [
    [
      '河道有動靜，{a}打到{boss}剩{hp}%！',
      'River action! {a} has the {boss} at {hp}%!',
      '河道有动静，{a}打到{boss}剩{hp}%！',
    ],
    [
      '看{boss}坑，{a}出手了！剩{hp}%。',
      'Eyes on the {boss} pit! {a} takes a swing. {hp}% left.',
      '看{boss}坑，{a}出手了！剩{hp}%。',
    ],
    [
      '{a}盯上了{boss}，血量到{hp}%。',
      '{a} goes for the {boss}, down to {hp}%.',
      '{a}盯上了{boss}，血量到{hp}%。',
    ],
    [
      '誰有懲擊？{boss}還有{hp}%，{a}在打。',
      'Who has Smite? The {boss} is at {hp}% under fire from {a}.',
      '谁有惩击？{boss}还有{hp}%，{a}在打。',
    ],
    [
      '導播來這裡！{a}在碰{boss}，剩{hp}%。',
      'Bring the camera over! {a} takes on the {boss} at {hp}%.',
      '导播来这里！{a}在碰{boss}，剩{hp}%。',
    ],
    [
      '這一下來自{a}！{boss}剩下{hp}%。',
      'There’s a hit from {a}! The {boss} has {hp}% left.',
      '这一下来自{a}！{boss}剩下{hp}%。',
    ],
    [
      '先別看線上，{boss}被{a}打到{hp}%了。',
      'Look away from lane. {a} has the {boss} down to {hp}%.',
      '先别看线上，{boss}被{a}打到{hp}%了。',
    ],
    [
      '報個血量，{boss}還有{hp}%，{a}出手了！',
      'Health check! {hp}% on the {boss} as {a} strikes!',
      '报个血量，{boss}还有{hp}%，{a}出手了！',
    ],
  ],
  siege: [
    ['警報響了，{tower}剩{hp}%！', 'Alarm bells! {tower} at {hp}%!', '警报响了，{tower}剩{hp}%！'],
    [
      '塔下需要支援！{tower}還有{hp}%。',
      'Help needed! {tower} has {hp}% left.',
      '塔下需要支援！{tower}还有{hp}%。',
    ],
    ['鏡頭切到{tower}，只剩{hp}%！', 'Cut to the {tower}, just {hp}% left!', '镜头切到{tower}，只剩{hp}%！'],
    [
      '{tower}血量掉到{hp}%，還守得住嗎？',
      '{tower} drops to {hp}%. Can it hold?',
      '{tower}血量掉到{hp}%，还守得住吗？',
    ],
    [
      '誰能回防？{tower}快撐不住了，{hp}%！',
      'Who can rotate back? {tower} is on {hp}%!',
      '谁能回防？{tower}快撑不住了，{hp}%！',
    ],
    [
      '地基鬆了！{tower}耐久只剩{hp}%。',
      'The foundations are giving way! {tower} at {hp}%.',
      '地基松了！{tower}耐久只剩{hp}%。',
    ],
    [
      '現在別走開，{tower}就剩{hp}%！',
      'Stay with us. {tower} has just {hp}% left!',
      '现在别走开，{tower}就剩{hp}%！',
    ],
    [
      '守塔倒數！{tower}還有{hp}%。',
      'Time to defend! {tower} is down to {hp}%.',
      '守塔倒数！{tower}还有{hp}%。',
    ],
  ],
  pressure: [
    [
      '{team}有{n}隻小兵到{goal}前面了！',
      '{team} has {n} minions at the {goal}!',
      '{team}有{n}个小兵到{goal}前面了！',
    ],
    [
      '看這波線，{team}的{n}隻小兵壓到{goal}了。',
      'Check the wave. {n} {team} minions at the {goal}.',
      '看这波线，{team}的{n}个小兵压到{goal}了。',
    ],
    [
      '得有人清線！{goal}前面有{team}的{n}隻小兵。',
      'That needs clearing! {n} {team} minions at the {goal}.',
      '得有人清线！{goal}前面有{team}的{n}个小兵。',
    ],
    [
      '數一數，{n}隻！{team}把兵線送到{goal}了。',
      'Count them! {team} gets {n} minions to the {goal}.',
      '数一数，{n}个！{team}把兵线送到{goal}了。',
    ],
    [
      '推進機會！{team}在{goal}前有{n}隻小兵。',
      'Chance to push! {team} has {n} minions near the {goal}.',
      '推进机会！{team}在{goal}前有{n}个小兵。',
    ],
    [
      '防線吃緊，{team}的{n}隻小兵就在{goal}旁。',
      'Pressure building. {n} {team} minions beside the {goal}.',
      '防线吃紧，{team}的{n}个小兵就在{goal}旁。',
    ],
  ],
  towers: [
    [
      '塔數盤點，藍方剩{b}座，紅方剩{r}座。',
      'Tower check. Blue has {b} standing, Red has {r}.',
      '塔数盘点，蓝方剩{b}座，红方剩{r}座。',
    ],
    [
      '看看小地圖，藍方還有{b}座塔，紅方{r}座。',
      'On the minimap, {b} towers left for Blue and {r} for Red.',
      '看看小地图，蓝方还有{b}座塔，红方{r}座。',
    ],
    [
      '哪條路好走？藍方有{b}座塔，紅方還有{r}座。',
      'Which lane is open? Blue has {b} towers, Red {r}.',
      '哪条路好走？蓝方有{b}座塔，红方还有{r}座。',
    ],
    [
      '先看防線，紅方還有{r}座塔，藍方{b}座。',
      'How are the defenses? {r} towers for Red, {b} for Blue.',
      '先看防线，红方还有{r}座塔，蓝方{b}座。',
    ],
    [
      '兩邊還有幾座塔？藍方{b}，紅方{r}。',
      'How many towers are left? Blue {b}, Red {r}.',
      '两边还有几座塔？蓝方{b}，红方{r}。',
    ],
    [
      '要往水晶走，藍方剩{b}座塔，紅方剩{r}座。',
      'On the way to the crystals, Blue has {b} towers and Red has {r}.',
      '要往水晶走，蓝方剩{b}座塔，红方剩{r}座。',
    ],
  ],
  pit: [
    [
      '{boss}還在，誰要先去探草？',
      'The {boss} is up. Who checks the brush first?',
      '{boss}还在，谁要先去探草？',
    ],
    [
      '下一步會是{boss}嗎？先看看河道。',
      'Could the {boss} be next? Check the river first.',
      '下一步会是{boss}吗？先看看河道。',
    ],
    [
      '想拿{boss}的話，得留一手懲擊。',
      'Save Smite if you want the {boss}.',
      '想拿{boss}的话，得留一手惩击。',
    ],
    [
      '{boss}就在河道，哪邊先靠？',
      'The {boss} is in the river. Who rotates first?',
      '{boss}就在河道，哪边先靠？',
    ],
    [
      '兵線推完，別忘了還有{boss}。',
      'Once you clear the wave, remember the {boss}.',
      '兵线推完，别忘了还有{boss}。',
    ],
    [
      '先聽個腳步聲，{boss}那邊得有人看。',
      'Listen for footsteps. Someone should watch the {boss}.',
      '先听个脚步声，{boss}那边得有人看。',
    ],
  ],
}

export function approximateGold(l: Lang, n: number) {
  const amount = Math.round(n / 100) * 100
  return amount
    ? tx(l, '約' + amount + '金', 'about ' + amount + ' gold', '约' + amount + '金')
    : tx(l, '不到一百金', 'under a hundred gold', '不到一百金')
}

export function readOpening(
  rotation: Rotation,
  l: Lang,
  key: keyof typeof openings,
  values: Record<string, string | number>,
) {
  const pool = openings[key]
  return tr(l, rotation.pick(pool, scriptSalt(pool))).replace(/\{(\w+)\}/g, (_, name: string) =>
    String(values[name]),
  )
}
