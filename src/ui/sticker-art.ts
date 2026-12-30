import type { StickerId } from '../sim/stickers.ts'

const ink = '#30202c', gold = '#ffda38', amber = '#f5a127', cream = '#fff1ba'
const lime = '#90dc62', rose = '#ff795e', cocoa = '#87603e'

function path(d: string, fill = ink) {
  return `<path fill="${fill}" d="${d}"/>`
}

function line(d: string, width = 3.6, stroke = ink) {
  return `<path fill="none" stroke="${stroke}" stroke-width="${width}" d="${d}"/>`
}

function shape(d: string, fill = gold, width = 3.8) {
  return `<path fill="${fill}" stroke="${ink}" stroke-width="${width}" d="${d}"/>`
}

function dot(x: number, y: number, r: number, fill = ink) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
}

// Lay down the whole white cut line first, so overlaps have only an ink seam.
function cut(...contours: string[]) {
  return `<g stroke="#fff" stroke-width="10" fill="#fff">${contours.map(d => `<path d="${d}"/>`).join('')}</g>`
}

function eye(x: number, y: number, r: number, glance = 0) {
  return dot(x, y, r, ink) + dot(x, y, r - 2, lime) + dot(x + glance, y, r * .55)
}

function smug() {
  const body = 'M12 62C15 51 11 42 13 32C17 10 40 4 56 12C72 20 70 41 82 54C91 64 94 84 80 88Q60 94 24 90C10 89 6 78 12 62Z'
  const arm = 'M20 79C37 81 59 75 70 69C72 61 83 60 87 68C94 86 72 92 48 92C33 92 16 90 20 79Z'
  const elbow = 'M35 62C34 73 32 88 21 88C4 88 8 61 25 54Z'
  const hand = 'M25 59Q20 51 25 48Q29 46 32 55L49 51Q56 51 53 57Q58 60 53 64Q55 68 49 70L35 72Z'
  const glint = 'M81 11Q82 22 92 24Q82 26 81 37Q79 26 70 24Q79 22 81 11Z'
  return cut(body, arm, elbow, glint)
    + shape(body)
    + path('M17 31Q21 9 45 13Q26 17 23 31Z', '#fff695')
    + path('M64 27Q68 46 75 51L81 56Q94 69 85 81L37 84L27 65Q58 62 64 27Z', amber)
    + path('M35 79Q47 55 67 72L58 85Z', cream)
    + shape('M18 32L37 33C38 48 18 48 18 32ZM46 29L65 26C68 41 47 45 46 29Z', lime, 2.6)
    + path('M21 32H32C33 43 21 43 21 32ZM49 29L60 27C61 38 50 39 49 29Z')
    + line('M17 31L38 33M45 29L66 25', 4)
    + line('M37 46Q50 47 58 43', 3.3)
    + shape(arm) + path('M37 89Q74 86 86 70Q90 90 37 89Z', amber)
    + shape(elbow) + path('M14 74Q14 65 22 60L26 64Z', '#fff695')
    + shape(hand, cocoa, 3.4)
    + line('M53 57L45 59M53 64L46 65', 2.5)
    + line('M29 57L27 51M36 58L47 55', 2.6, '#cc9659')
    + shape(glint, '#fff48b', 3)
}

function grin() {
  const body = 'M17 66C20 56 14 17 43 15C67 11 74 31 79 51C81 60 94 70 87 81C80 92 24 98 14 81Q10 75 17 66Z'
  const ears = 'M33 23C20 6 6 21 7 44C8 57 19 54 21 42Q23 29 28 32Q37 33 33 23ZM59 19C64 2 81 7 89 22C102 47 85 49 79 33Q73 18 68 25C63 31 57 26 59 19Z'
  const mouth = 'M26 56Q51 60 72 46C70 67 65 78 54 79Q37 81 26 56Z'
  const rays = 'M9 63L14 66M6 74L11 73M89 49L93 45M92 56L96 55'
  return cut(body, ears)
    + shape(body)
    + path('M34 22Q43 13 56 19Q46 19 36 28ZM22 35Q23 31 28 31L24 46Z', '#fff696')
    + path('M71 37Q77 62 67 74Q57 86 37 83Q22 81 16 75C17 91 73 92 85 80Q90 73 81 62Z', amber)
    + shape(ears, cocoa)
    + path('M10 42Q8 20 20 20Q14 24 14 38ZM65 16Q75 4 85 24Q72 13 65 19Z', '#c29454')
    + path('M24 44C24 31 39 30 43 40Q33 35 24 44ZM53 38C54 24 68 24 71 34Q62 29 53 38Z')
    + line('M24 50L30 48M69 40L75 38', 5, rose)
    + path(mouth, '#6e2635')
    + path('M29 57Q51 60 70 48Q67 58 58 60Q54 63 49 62Q45 65 41 63Q34 65 29 57Z', '#fff')
    + path('M40 72Q44 66 52 69Q59 63 65 68Q55 86 40 72Z', '#ff6871')
    + line(mouth, 3.6)
    + line(rays, 6.5, '#fff')
    + line(rays, 3, '#ff9732')
}

function shook() {
  const fan = 'M46 72C49 18 80 6 79 35C91 21 98 39 86 50C101 46 94 71 67 77Z'
  const comb = 'M31 34C20 21 24 5 35 16C38 2 48 2 50 17C62 4 67 23 54 36Z'
  const body = 'M17 78C25 63 11 29 39 27C72 23 62 59 76 75Q87 92 50 92Q20 93 17 78Z'
  const wings = 'M22 85C5 87 3 53 10 54Q17 53 28 70M63 73Q83 47 86 64C87 79 75 92 66 87'
  const shock = 'M8 41L14 36L8 27L19 30L18 20'
  return cut(fan, comb, body, wings, shock)
    + shape(fan, '#ffbc32')
    + line('M79 35L67 51M86 50L71 61', 3.1, '#ae4e28')
    + shape(comb, '#ff443d')
    + path('M38 25Q36 9 43 10L42 24Z', '#ff9470')
    + shape(body)
    + path('M55 35Q62 48 57 65Q51 84 24 85Q43 95 75 86L69 74L61 47Z', amber)
    + shape(wings) + line('M11 61L13 70M81 64L75 71', 3, '#fff596')
    + dot(29, 48, 12) + dot(54, 46, 13)
    + dot(29, 48, 9.3, '#bafa83') + dot(54, 46, 10.3, '#bafa83')
    + dot(29, 48, 3.4) + dot(54, 46, 3.6)
    + shape('M35 69C34 58 49 56 50 68C52 84 36 85 35 69Z', '#62243c', 3.2)
    + path('M38 73Q42 68 48 72Q44 83 38 73Z', '#ff7769')
    + line(shock, 5, '#f64034')
}

function gg() {
  const bob = 'M10 68Q13 59 10 42C7 19 26 8 42 8C67 8 77 28 74 43L77 68Q60 74 10 68Z'
  const face = 'M17 43Q19 29 46 21Q54 28 63 30Q73 40 65 54C57 70 23 71 17 49Z'
  const bowl = 'M20 72Q40 65 78 72Q80 94 53 93Q22 94 20 72Z'
  const thumb = 'M64 64Q66 57 76 49L77 39C78 30 88 32 87 47L86 52Q97 50 92 61Q96 66 91 70Q93 78 83 80L74 81Q59 79 64 64Z'
  const letters = 'M28 70C20 63 10 70 10 81C10 93 21 93 27 88L28 80H21M58 70C50 63 40 70 40 81C40 93 51 93 57 88L58 80H51'
  return cut(bob, bowl, thumb)
    + shape(bob, '#67403b')
    + path('M14 42C10 20 33 7 51 12Q25 13 14 42ZM48 14Q62 15 67 28Z', '#a26948')
    + path('M15 50Q19 60 33 62L31 68L13 66ZM48 62L66 46L67 64L51 68Z', '#49283a')
    + dot(13, 45, 5, gold) + dot(69, 45, 5, gold)
    + shape(face, cream, 3.1)
    + path('M20 48Q42 68 66 46Q61 63 43 63Q24 63 20 48Z', '#ffd78a')
    + line('M25 48L29 48M56 47L60 46', 5, rose)
    + line('M24 40Q30 34 35 40', 3.4)
    + path('M44 37Q50 29 61 32Q60 36 55 35Z')
    + dot(53, 38, 6.4) + dot(53, 41, 2.8, '#99512f') + dot(51, 36, 2.2, '#fff')
    + shape('M36 48Q43 50 51 46Q45 62 36 48Z', '#ff6472', 2.6)
    + shape(bowl, '#97a6bb')
    + path('M25 73Q46 67 75 73Q61 80 25 73ZM54 79L65 78L61 88L54 90Z', '#fff')
    + line(thumb, 8, '#fff') + shape(thumb, cream)
    + path('M66 69Q73 78 89 73Q88 81 71 78Z', '#ffb967')
    + line('M92 61L84 62M91 70L84 70M84 52L78 53', 3)
    + `<g transform="translate(1 -1) skewY(-4)">`
    + line(letters, 18, '#fff') + line(letters, 12.5) + line(letters, 7, '#54f9dd')
    + '</g>'
}

function sly() {
  const neck = 'M30 90C31 74 52 66 40 50C22 48 12 43 12 30Q12 26 14 22C3 12 17 0 25 12Q38 6 53 13C63 0 78 13 67 24C77 42 59 42 65 60C71 77 82 77 83 90Q56 96 30 90Z'
  const dots = 'M74 46H91Q94 46 94 51Q94 56 91 56H74Q70 56 70 51Q70 46 74 46Z'
  return cut(neck, dots)
    + shape(neck)
    + path('M39 49Q49 47 61 42Q56 59 65 73Q75 86 74 90Q53 93 40 89C41 76 60 70 39 49Z', cream)
    + path('M18 39Q40 48 68 34Q64 41 52 47L43 51L40 48Q24 47 18 39Z', amber)
    + path('M15 18C10 12 18 9 21 14ZM58 15C65 7 70 16 64 20Z', '#af5f29')
    + path('M27 16Q34 11 45 14Q32 15 29 21Z', '#fff796')
    + eye(23, 29, 9.3, 2.4) + eye(49, 28, 10.5, 3.2)
    + path('M15 25L18 19L27 17L35 20L34 27ZM36 25L41 17L53 15L62 21L62 23Z', gold)
    + line('M15 25L32 27M39 25L60 22', 3.6)
    + line('M29 41L46 40', 3)
    + line('M42 50Q52 49 56 46', 3, '#a56225')
    + dot(73, 51, 3.3) + dot(82, 51, 3.3) + dot(91, 51, 3.3)
}

function sweat() {
  const shell = 'M46 12C67 12 85 44 85 64C85 85 67 92 46 92S8 86 8 64C8 42 26 12 46 12Z'
  const drop = 'M82 8C80 16 64 27 64 39C64 57 92 58 92 39Q92 25 82 8Z'
  const shiver = 'M9 38L6 31L12 29L10 21M87 82L92 78L88 73L93 68'
  return cut(shell, drop, shiver)
    + shape(shell)
    + path('M12 71Q22 86 47 83Q73 81 81 54Q93 89 46 90Q17 91 12 71Z', amber)
    + path('M16 43Q28 12 48 14Q57 14 67 26Q39 19 16 43Z', '#fff693')
    + line('M31 22V30M39 18V28M47 19V27', 3.4, '#a0654e')
    + eye(27, 44, 10.5) + eye(51, 44, 10.5)
    + line('M30 61Q39 57 49 61', 3.4)
    + shape(drop, '#49dbff', 3.6)
    + path('M68 43Q86 51 87 27Q97 57 73 49Z', '#2391ef')
    + line('M71 38Q72 33 77 28', 4, '#fff')
    + line(shiver, 3.8)
}

function cheers() {
  const body = 'M25 49Q27 25 49 24C65 24 72 37 74 50L81 44L92 53Q88 67 75 74Q81 93 51 93Q21 93 25 74Q11 66 8 53L19 45Z'
  const fists = 'M8 54Q3 47 9 42Q10 35 17 39Q24 37 23 46L19 52ZM82 51L77 45Q77 36 83 38Q89 34 91 41Q97 45 92 52Z'
  const crown = 'M30 29L25 10L39 17L46 6L54 17L67 9L63 28Q47 23 30 29Z'
  const stars = 'M15 12L18 19L25 21L20 26L20 33L14 29L7 31L9 24L6 18L12 18ZM83 9L86 16L94 18L88 23L89 31L82 27L75 30L77 22L72 16L80 16Z'
  return cut(body, fists, crown, stars)
    + shape(fists, cocoa)
    + shape(body)
    + path('M28 71Q54 86 73 67Q83 90 51 91Q26 91 28 71Z', amber)
    + path('M33 87Q46 69 66 89Q47 94 33 87Z', cream)
    + shape(crown, '#ffb320')
    + path('M30 15L39 20L46 10L53 20L63 14L60 21Q48 18 33 23Z', '#fffa83')
    + shape('M42 23L46 17L52 22L47 28Z', '#ff4d5a', 2)
    + dot(35, 44, 9, lime) + dot(63, 43, 9, lime)
    + line('M28 46L36 40L42 45M56 44L62 39L70 44', 4.2)
    + line('M26 54H30M68 53H72', 5, rose)
    + shape('M35 55Q49 59 63 54C60 78 39 79 35 55Z', '#672234', 3)
    + path('M41 65Q48 59 57 65Q50 74 41 65Z', '#ff7172')
    + shape(stars, '#fff355', 2.8)
}

function huh() {
  const baby = 'M12 66C4 39 12 20 33 20C53 20 55 43 65 50Q77 53 74 59Q73 63 66 67L65 72C76 65 88 71 83 82Q78 91 58 87Q50 91 39 88C30 100 15 89 18 79Z'
  const mark = 'M58 23C58 3 91 0 93 18C95 31 82 32 82 38L71 40C67 27 84 26 80 19Q75 13 70 24Z'
  const arm = 'M29 70Q18 51 9 57C0 65 13 77 20 78'
  return cut(baby, mark, arm)
    + shape(baby)
    + path('M15 40Q17 24 33 23Q23 29 22 36Z', '#fff790')
    + path('M22 77Q56 85 65 61L73 59L63 66L62 77Q81 65 82 77Q81 85 58 85Q43 93 22 77Z', amber)
    + path('M27 74C23 59 47 50 55 68C64 89 33 93 27 74Z', cream)
    + shape(arm, gold, 3.5)
    + line('M18 79Q32 73 38 87M58 86Q56 77 65 73', 3.4)
    + eye(24, 46, 11.6, 1.8) + eye(47, 38, 12.4, 2)
    + dot(28, 43, 2.4, '#fff') + dot(51, 35, 2.6, '#fff')
    + shape('M34 55C32 49 40 47 42 52C45 58 36 62 34 55Z', '#f46752', 2.9)
    + shape(mark, '#47edda')
    + path('M62 19Q64 10 74 10Q67 12 66 19Z', '#fff')
    + dot(79, 49, 9.4, '#fff') + dot(79, 49, 6.9) + dot(79, 49, 3.8, '#44e4e0')
}

const art: Record<StickerId, string> = {
  smug: smug(), grin: grin(), shook: shook(), gg: gg(),
  sly: sly(), sweat: sweat(), cheers: cheers(), huh: huh(),
}

export function stickerArt(id: StickerId, size = 64): string {
  const side = Number.isFinite(size) && size > 0 ? size : 64
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 100 100" aria-hidden="true"><g stroke="none" stroke-linejoin="round" stroke-linecap="round">${art[id]}</g></svg>`
}
