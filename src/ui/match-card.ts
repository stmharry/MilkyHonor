import { tr, tx } from '../i18n.ts'
import type { Report } from '../meta/report.ts'
import { augments } from '../sim/augments.ts'
import { heroes } from '../sim/heroes.ts'
import type { Lang } from '../sim/types.ts'
import { awardIcon, medalName } from './awards.ts'
import { capIcon, sigil } from './bridge-art.ts'
import { icon } from './icons.ts'
import { modes, portrait } from './words.ts'

const gold = '#ffdf96'
const bright = '#fff7de'
const jade = '#84efe1'
const pale = '#c8dfe6'
const ink = '#062333'
const display = 'Cinzel, Daybreak, Cloudrise, serif'
const body = 'system-ui, Cloudrise, sans-serif'
const jewels = { silver: '#c7e6ff', gold, prismatic: '#e3aaff' }

// All URLs come from the installed game. Player names go only to fillText.
function image(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}
function vector(svg: string, color = gold) {
  // HUD sigils inherit CSS color and size. Give these SVGs a standalone viewport.
  if (!svg.includes('xmlns=')) svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" ')
  return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replaceAll('currentColor', color)))
}

async function art({ me, mode }: Report) {
  const prize = me.winner ? 'winner' : me.medal
  const [land, hero, crown, medals, items, hand] = await Promise.all([
    image('./art/' + mode + '.webp'),
    image(portrait(me.hero)),
    prize ? vector(awardIcon(prize, 128)) : null,
    Promise.all(me.medals.map((key) => vector(awardIcon(key, 80)))),
    Promise.all(me.items.map((key) => key && key !== 'empty' ? vector(key === 'cappa' ? capIcon() : icon('item-' + key, 96)) : null)),
    Promise.all(me.augments.map((key) => vector(sigil(key), jewels[augments[key].rank]))),
    ...['800 32px Cinzel', '800 32px Daybreak', '700 24px Cloudrise'].map((face) =>
      document.fonts.load(face).catch(() => []),
    ),
  ])
  return { land, hero, crown, medals, items, hand }
}

/** A self-contained 16:9 keepsake. Only the local player's identity appears. */
export async function renderMatchCard(report: Report, lang: Lang): Promise<Blob> {
  const { me, won, seconds, mode } = report
  const { score } = me
  const { land, hero, crown, medals, items, hand } = await art(report)
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 675
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('Match card canvas unavailable')
  const paint: CanvasRenderingContext2D = context
  paint.imageSmoothingQuality = 'high'
  const accent = won ? jade : '#ffab97'
  const t = (tw: string, en: string, cn: string) => tx(lang, tw, en, cn)
  const heroName = tr(lang, heroes[me.hero].name)
  const peers = mode === 'duel' ? report.players : report.players.filter((p) => p.team === me.team)
  const center = 292
  function gradient(x: number, y: number, dx: number, dy: number, ...colors: string[]) {
    const g = paint.createLinearGradient(x, y, x + dx, y + dy)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const foil = gradient(0, 0, 1200, 675, '#a3692e', bright, '#ce9543', bright, '#ac793f')
  function text(value: string, x: number, y: number, px: number, max: number,
    color: string | CanvasGradient = bright, align: CanvasTextAlign = 'center', face = body, weight = 700) {
    paint.font = weight + ' ' + px + 'px ' + face
    const width = paint.measureText(value).width
    if (width > max) paint.font = weight + ' ' + Math.max(17, Math.floor(px * max / width)) + 'px ' + face
    paint.textBaseline = 'middle'
    paint.textAlign = align
    paint.fillStyle = color
    paint.fillText(value, x, y, max)
  }
  function stroke(color: string | CanvasGradient, width = 1) {
    paint.strokeStyle = color
    paint.lineWidth = width
    paint.stroke()
  }
  function rule(x: number, y: number, width: number, color: string | CanvasGradient) {
    paint.fillStyle = color
    paint.fillRect(x, y, width, 1.5)
  }
  function jewel(x: number, y: number, r: number, color: string | CanvasGradient) {
    paint.beginPath()
    paint.moveTo(x - r, y)
    paint.lineTo(x, y - r * 1.4)
    paint.lineTo(x + r, y)
    paint.lineTo(x, y + r * 1.4)
    paint.closePath()
    paint.fillStyle = color
    paint.fill()
  }
  function plate(x: number, y: number, width: number, height: number, corner: number) {
    paint.beginPath()
    paint.moveTo(x + corner, y)
    paint.lineTo(x + width - corner, y)
    paint.lineTo(x + width, y + corner)
    paint.lineTo(x + width, y + height - corner)
    paint.lineTo(x + width - corner, y + height)
    paint.lineTo(x + corner, y + height)
    paint.lineTo(x, y + height - corner)
    paint.lineTo(x, y + corner)
    paint.closePath()
  }
  // A print has its own palette, independent of the viewer's CSS and device DPR.
  paint.fillStyle = ink
  paint.fillRect(0, 0, 1200, 675)
  if (land) paint.drawImage(land, -452, 0, 675 * land.width / land.height, 675)
  paint.fillStyle = gradient(0, 0, 780, 0, '#071a3666', '#041e2c17', '#082633dd', ink)
  paint.fillRect(0, 0, 1200, 675)
  paint.fillStyle = gradient(0, 0, 0, 675, '#031926ef', '#082733ae', '#17343900', '#042133ef', '#021626')
  paint.fillRect(0, 0, 1200, 675)
  const light = paint.createRadialGradient(943, 85, 0, 943, 85, 520)
  light.addColorStop(0, won ? '#23c7b926' : '#be525239')
  light.addColorStop(1, '#2d927200')
  paint.fillStyle = light
  paint.fillRect(0, 0, 1200, 675)
  for (const edge of [15, 22]) {
    plate(edge, edge, 1200 - 2 * edge, 675 - 2 * edge, 26)
    stroke(edge === 15 ? foil : '#ebd29369', edge === 15 ? 2 : 1)
  }
  for (const x of [34, 1166]) for (const y of [34, 641]) {
    jewel(x, y, 8, foil)
    jewel(x, y, 4, ink)
    jewel(x, y, 2, accent)
  }

  // A sun dial frames the portrait without obscuring the hero's silhouette.
  text(t('奶蛙榮耀', '奶蛙榮耀', '奶蛙荣耀') + ' · Honor of Naiwa', center, 68, 26, 456, gold, 'center', display, 800)
  paint.save()
  paint.shadowColor = '#04192e'
  paint.shadowBlur = 15
  paint.shadowOffsetY = 5
  const title = won ? t('勝利', 'VICTORY', '胜利') : t('落敗', 'DEFEAT', '落败')
  text(title, center, 150, lang === 'en' ? 82 : 90, 453,
    gradient(0, 109, 0, 79, bright, won ? '#ffe8a7' : '#ffd1bd', won ? '#e8a342' : '#eb7963'), 'center', display, 900)
  paint.restore()
  const cy = 331
  function ring(r: number) {
    paint.beginPath()
    paint.arc(center, cy, r, 0, Math.PI * 2)
  }
  ring(134)
  stroke('#ffedbb99', 1.5)
  for (let i = 0; i < 36; i++) {
    const angle = i * Math.PI / 18
    jewel(center + 134 * Math.cos(angle), cy + 134 * Math.sin(angle), i % 9 ? 1.5 : 6, gold)
  }
  ring(122)
  paint.fillStyle = gradient(0, cy - 122, 0, 244, won ? '#102f49' : '#381e39', won ? '#257b83' : '#87505a', '#fed88c')
  paint.fill()
  paint.save()
  paint.clip()
  if (hero) paint.drawImage(hero, center - 120, cy - 116, 240, 240)
  else text(heroName, center, cy, 34, 210)
  paint.restore()
  ring(122)
  stroke(gradient(center - 80, cy - 85, 180, 180, bright, '#d79e45', bright, '#b47529'), 5)
  for (const direction of [-1, 1]) {
    const x = center + direction * 163
    rule(direction === -1 ? x - 64 : x, cy, 64, gold)
    jewel(x, cy, 6, gold)
    jewel(x, cy, 3, ink)
  }
  const identityY = medals.length ? 507 : 528
  text(me.name || t('玩家', 'Player', '玩家'), center, identityY, 36, 451, bright, 'center', body, 800)
  text(heroName + '   ·   Lv. ' + me.level, center, identityY + 42, 23, 430, accent)
  medals.forEach((badge, i) => {
    const x = center + (i - (medals.length - 1) / 2) * 226
    plate(x - 108, 580, 216, 48, 11)
    paint.fillStyle = '#11303f'
    paint.fill()
    stroke('#dab87499', 1.5)
    if (badge) paint.drawImage(badge, x - 99, 583, 42, 42)
    text(medalName(lang, me.medals[i]), x + 19, 605, 19, 144, gold)
  })

  const left = 566
  const right = 1125
  const span = right - left
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  text(tr(lang, modes[mode]), left, 70, 28, 372, bright, 'left', display)
  text(clock, right, 70, 27, 138, pale, 'right')
  for (const y of [107, 306, 512]) {
    rule(left, y, span, '#dec0817a')
    jewel(left, y, 3, gold)
    jewel(right, y, 3, gold)
  }
  const kda = [
    [t('擊殺', 'Kills', '击杀'), score.kills],
    [t('死亡', 'Deaths', '死亡'), score.deaths],
    [t('助攻', 'Assists', '助攻'), score.assists],
  ] as const
  kda.forEach(([label, value], i) => {
    const x = left + 51 + 118 * i
    text(String(value), x, 190, 65, 99, bright, 'center', display, 800)
    text(label, x, 249, 21, 109, pale)
    if (i < 2) text('/', x + 59, 190, 38, 24, '#87a6ad', 'center', display, 400)
  })
  const prize = me.winner ? t('勝者', 'Winner', '胜者') : me.medal
  const badgeColor = me.medal === 'SVP' ? '#def2ff' : gold
  const bx = 1037
  plate(bx - 88, 125, 176, 163, 22)
  paint.fillStyle = gradient(0, 125, 0, 163, '#072030c2', '#0f3549')
  paint.fill()
  stroke(prize ? badgeColor : '#82aab3', 1.5)
  if (crown) paint.drawImage(crown, bx - 29, 123, 58, 58)
  text(me.rating.toFixed(1), bx, prize ? 212 : 188, 52, 148, badgeColor, 'center', display, 800)
  text(prize || t('評分', 'Rating', '评分'), bx, prize ? 262 : 241, 23, 150, prize ? badgeColor : pale, 'center', display, 800)

  const stats = [
    ['damage', t('輸出', 'Damage', '输出'), '#ff9980'],
    ['taken', t('承傷', 'Taken', '承伤'), jade],
    ['earned', t('金幣', 'Gold', '金币'), gold],
  ] as const
  stats.forEach(([key, label, color], index) => {
    const y = 353 + 56 * index
    const value = Math.round(score[key])
    const best = Math.max(1, value, ...peers.map((p) => Math.round(p.score[key])))
    text(label, left, y, 22, 108, pale, 'left')
    const length = 314 * value / best
    paint.fillStyle = '#325060'
    paint.fillRect(left + 120, y - 5, 314, 10)
    paint.fillStyle = gradient(left + 120, y, 314, 0, color + '99', color)
    paint.fillRect(left + 120, y - 5, length, 10)
    if (length) jewel(left + 120 + length, y, 6, color)
    text(value.toLocaleString('en-US'), right, y, 24, 108, bright, 'right')
  })

  const aram = mode === 'aram'
  text(t('裝備', 'Equipment', '装备'), left, 547, 18, 230, pale, 'left')
  const size = aram ? 51 : 63
  for (let i = 0; i < 6; i++) {
    const x = left + i * (aram ? 59 : 99)
    const y = 598 - size / 2
    plate(x, y, size, size, 9)
    paint.fillStyle = items[i] ? '#0d3a4c' : '#122e3b'
    paint.fill()
    stroke(items[i] ? '#ecc67c' : '#466371', 1.5)
    const img = items[i]
    if (img) paint.drawImage(img, x + 2, y + 2, size - 4, size - 4)
    else jewel(x + size / 2, 598, 3, '#456574')
  }
  if (aram) {
    text(t('增幅', 'Augments', '增幅'), right - 184, 547, 18, 180, pale, 'left')
    hand.forEach((img, i) => {
      const x = right - 164 + i * 48
      jewel(x, 598, 23, jewels[augments[me.augments[i]].rank])
      jewel(x, 598, 21, ink)
      if (img) paint.drawImage(img, x - 13, 585, 26, 26)
    })
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error('Unable to encode match card')), 'image/png')
  })
}
