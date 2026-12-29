import { escapeText } from './hud/markup.ts'
import type { StatTone } from './stat-icons.ts'

// Uppercase abbreviations are case-sensitive. In particular, "as" is common
// between a scaling stat and the kind of damage it deals.
const labels = {
  ad: '物攻|物理攻擊|物理攻击|物理傷害|物理伤害|物傷|物伤|AD|physical|attack damage|physical attack|physical damage|physical DMG',
  apen: '物穿|物理穿透|護甲穿透|护甲穿透|雙穿|双穿|破甲|armor pen|armor penetration|physical penetration|dual pen|armor shred',
  as: '攻速|攻擊速度|攻击速度|AS|attack speed',
  crit: '暴擊率|暴击率|暴擊傷害|暴击伤害|暴傷|暴伤|暴擊|暴击|暴|crit|crits|critical|crit chance|critical chance|crit damage|critical damage|critical strike chance|critical strike damage',
  vamp: '普攻吸血|技能吸血|全能吸血|物理吸血|法術吸血|法术吸血|吸血|lifesteal|life steal|spell vamp|omnivamp|vamp',
  ap: '法強|法强|法術強度|法术强度|魔法傷害|魔法伤害|法術傷害|法术伤害|魔傷|魔伤|法傷|法伤|AP|ability power|magic power|magic damage|magical damage|magic DMG',
  mpen: '法穿|魔穿|法術穿透|法术穿透|魔法穿透|magic pen|magic penetration|magical penetration',
  hp: '最大生命值|最大生命|當前生命|当前生命|已損生命|已损生命|生命值|生命|血量|治療|治疗|回血|回復傷害的|回复伤害的|補血|补血|殘血|残血|加血|血|HP|max HP|current HP|missing HP|health|max health|missing health|heal|heals|healing|regen|regeneration',
  mp: '最大法力值|最大法力|法力值|法力|藍量|蓝量|回魔|回藍|回蓝|魔|藍|蓝|MP|max MP|mana|max mana',
  armor:
    '物防|雙防|双防|護甲|护甲|護盾|护盾|套盾|生盾|轉盾|转盾|盾|防禦|防御|DEF|armor|defense|defenses|shield|shields|shielding',
  mr: '魔防|法防|魔抗|魔法抗性|法術防禦|法术防御|MR|magic resist|magic resistance|magical resistance',
  haste:
    '冷卻縮減|冷却缩减|冷卻|冷却|技能急速|一技能急速|二技能急速|一、二技能急速|大招急速|急速|CD|CDR|cooldown reduction|cooldown|cooldowns|skill haste|ability haste|ultimate haste|Q haste|E haste|R haste|Q/E haste|Q and E haste|haste',
  ms: '移速|移動速度|移动速度|加速|緩速|減速|减速|速|MS|move speed|movement speed|speed|faster|slow|slows|slowing',
  tenacity: '韌性|韧性|韌|韧|tenacity',
  true: '真傷|真伤|真實傷害|真实伤害|true damage|true DMG',
} satisfies Record<StatTone, string>

type Stat = keyof typeof labels
const terms = new Map<string, Stat>()
for (const stat of Object.keys(labels) as Stat[]) {
  for (const term of labels[stat].split('|')) {
    terms.set(/^[A-Z]+$/.test(term) ? term : term.toLowerCase(), stat)
  }
}

// Longest phrase wins. English words need boundaries, while Chinese stats
// can run together. Single-character shorthand is for compact captions only.
const names = [...terms.keys()].sort((a, b) => b.length - a.length)
const english = names
  .filter((s) => /^[a-z]/i.test(s))
  .map((s) => (s === 'physical' ? 'physical(?= and magic damage)' : s))
  .join('|')
const chinese = names.filter((s) => !/^[a-z]/i.test(s) && s.length > 1).join('|')
const short = names.filter((s) => s.length === 1).join('')
const token = new RegExp(
  String.raw`(?<![a-z_])(?<!non-)(?:${english})(?!\w)|${chinese}|(?<!\p{Script=Han})[${short}](?!\p{Script=Han})` +
    String.raw`|((?:[+−-][ \t]?|(?<![\w.]))\d{1,7}(?:\.\d{1,5})?%?(?:s\b| ?秒)?)(?!\d)`,
  'giu',
)

interface Part {
  start: number
  end: number
  stat?: Stat
  number: boolean
}

function gap(text: string, left: Part, right: Part) {
  return text.slice(left.end, right.start).trim()
}

// Skill Haste and cooldowns share a color. Only cooldowns are measured in seconds.
function cooldown(text: string, part: Part | undefined) {
  return part?.stat === 'haste' && !part.number && /^(?:冷[卻却]|CD|cooldown)/i.test(text.slice(part.start, part.end))
}

function seconds(text: string, part: Part | undefined) {
  return part?.number && /[s秒]$/.test(text.slice(part.start, part.end))
}

function associate(text: string, parts: Part[], i: number) {
  const part = parts[i]
  const prev = parts[i - 1]
  const next = parts[i + 1]
  const before = text.slice(prev?.end ?? 0, part.start).trim()
  const after = next && gap(text, part, next)
  if (seconds(text, part)) {
    // Compact captions can omit "cooldown" after a slot, e.g. "Q/E −1.0s".
    if (/^[−-]/.test(text[part.start]) && /(?:\bQ\/E|\bR|大招|一、二技能)$/.test(before)) return 'haste'
    if (cooldown(text, prev) && /^(?:by|各?(?:[減减]少?|[縮缩]短|返[還还]))?$/i.test(before)) return 'haste'
    if (
      cooldown(text, next) &&
      /^(?:(?:off|from|of) )?(?:all skill|skill|Q\/E|Q and E|R|ultimate|剩[餘余])?$/i.test(after)
    )
      return 'haste'
    // Dawn lists an alternative refund on crit, with the crit label first in Chinese.
    const refund = prev?.stat === 'crit' ? parts[i - 2] : prev
    if (
      seconds(text, refund) &&
      refund.stat === 'haste' &&
      /^(?:each, or|，暴擊時改為|，暴击时改为)$/i.test(gap(text, refund, part))
    )
      return 'haste'
    return
  }

  // Axe states the stack cap after the duration, which should stay uncolored.
  if (parts[i - 2]?.stat === 'haste' && seconds(text, prev) && /^(?:, up to|，最多)$/i.test(before)) return 'haste'

  // "+15% speed +20% tenacity" is prefix-first, "體型 +45% 血量 +38%" suffix-first.
  const following = parts[i + 2]
  const result = parts[i + 3]
  const hasSuffix =
    following?.number &&
    /^[+−-]/.test(text[following.start]) &&
    !gap(text, next, following) &&
    !(result?.stat && !gap(text, following, result))
  if (next?.stat && !after && !hasSuffix) return next.stat
  if (
    prev?.stat &&
    !prev.number &&
    /^(?:[:：]|by|for|received by|cap at|各上限|提高|再提高|各提高|各|降低|低於|低于|跌破|的)?$/i.test(before)
  ) {
    return prev.stat
  }
  if (
    next?.stat &&
    /^(?:of(?: your| their| bonus| current enemy| the target’s| a hero’s)?|permanent|flat|more|的|點|点|目標|目标)$/i.test(
      after,
    )
  ) {
    return next.stat
  }

  // "120 (+0.4 AP) physical damage" and "55 + 25% AD magic damage".
  // The base follows the result type, the coefficient follows the scaling stat.
  if (
    next?.number &&
    text[next.start] === '+' &&
    /^[（(]?$/.test(after) &&
    following?.stat &&
    !gap(text, next, following)
  ) {
    if (result?.stat && /^[)）]?\s*的?$/.test(gap(text, following, result))) return result.stat
    return following.stat
  }
}

/** Convert plain game copy to inline HTML. Never reparse escaped text or inserted markup. */
export function statText(text: string): string {
  const parts: Part[] = []
  for (const match of text.matchAll(token)) {
    const word = match[0]
    const stat = terms.get(word) ?? terms.get(word.toLowerCase())
    if (stat || match[1]) {
      parts.push({ start: match.index, end: match.index + word.length, stat, number: !!match[1] })
    }
  }
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].number) parts[i].stat = associate(text, parts, i)
  }

  let html = ''
  let cursor = 0
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (!part.stat) continue
    const next = parts[i + 1]
    const pair = next?.stat === part.stat && next.number !== part.number && !gap(text, part, next)
    const end = pair ? parts[++i].end : part.end
    html += escapeText(text.slice(cursor, part.start))
    html += `<span class="ui-stat-text" data-stat="${part.stat}">${escapeText(text.slice(part.start, end))}</span>`
    cursor = end
  }
  return (html + escapeText(text.slice(cursor))).replaceAll('\r', '&#13;')
}
