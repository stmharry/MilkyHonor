// A cut stone set in a winged lily pad. The seven settings follow the rank record.
const stones = [
  ['#ffedab', '#ec8e4a', '#80372a'],
  ['#f5ffff', '#aed7ee', '#465c98'],
  ['#fffaca', '#ffc638', '#ac571c'],
  ['#eafff4', '#6fefc4', '#08758c'],
  ['#ebfcff', '#65ceff', '#3740b7'],
  ['#ffe3ff', '#ce75ff', '#5c35ad'],
  ['#fffaba', '#fb6542', '#ab1238'],
]
// A guest has no tier. Keep the setting, but leave the stone unranked.
// A second, visible crest needs its own SVG IDs even inside a modal.
export function rankCrest(tier: number, prefix: 'rank' | 'rq' | 'record' = 'rank') {
  const [light, mid, dark] = stones[tier] ?? ['#dbe7ee', '#899eac', '#394f61']
  return `<svg class="rank-crest"${tier < 0 ? ' data-unranked' : ''} viewBox="0 0 200 152" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${prefix}-gold" x2="0" y2="1">
        <stop stop-color="#fffced"/><stop offset=".27" stop-color="#ffda78"/>
        <stop offset=".53" stop-color="#af6528"/><stop offset=".68" stop-color="#ffeb9c"/><stop offset="1" stop-color="#bd742e"/>
      </linearGradient>
      <linearGradient id="${prefix}-metal" x1=".1" y1="0" x2=".7" y2="1">
        <stop stop-color="#92501e"/><stop offset=".32" stop-color="#ffdc82"/><stop offset=".55" stop-color="#fff9da"/><stop offset=".81" stop-color="#bc7a38"/><stop offset="1" stop-color="#f9d372"/>
      </linearGradient>
      <linearGradient id="${prefix}-stone" x2=".3" y2="1">
        <stop stop-color="${light}"/><stop offset=".5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/>
      </linearGradient>
      <g id="${prefix}-wing">
        <path d="M92 123Q58 130 31 101L49 103 26 86 17 69 36 73Q17 64 5 31Q27 47 69 46L87 64Z" fill="#713f25"/>
        <path d="M74 48Q32 47 3 27Q11 55 30 65L16 63Q24 87 50 94L33 95Q52 116 86 114Z" fill="url(#${prefix}-gold)" stroke="#ffefac"/>
        <path d="M6 31Q27 50 65 54L69 61Q28 54 6 31M23 69Q44 78 64 77L65 84Q41 82 23 69M40 98Q61 104 75 100L76 106Q58 109 40 98" fill="#fff5b5"/>
        <path d="M10 39Q35 64 66 63L71 72 40 64Q20 57 10 39M22 73Q46 87 68 85L74 94Q39 90 22 73M42 100Q62 113 80 106L83 114Q58 115 42 100" fill="#80451f"/>
        <path d="M22 37L41 23 64 36 78 24 99 61 60 49Z" fill="url(#${prefix}-metal)" stroke="#ffdf8d"/>
        <path d="M33 37L41 29 62 44Z" fill="#3f465e"/>
        <path d="M49 113Q69 120 89 112L98 127Q67 134 49 113" fill="url(#${prefix}-metal)"/>
      </g>
      <path id="${prefix}-spark" d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12" fill="#fff8cd"/>
    </defs>
    <circle cx="100" cy="76" r="65" stroke="#fff5bf" stroke-opacity=".45" stroke-dasharray="39 5 5 5"/>
    <circle cx="100" cy="76" r="61" stroke="#ffe498" stroke-opacity=".4"/>
    <use href="#${prefix}-wing"/><use href="#${prefix}-wing" transform="translate(200) scale(-1 1)"/>
    <path d="M100 4 113 28 142 16 147 57Q148 113 100 146Q52 113 53 57L58 16 87 28Z" fill="url(#${prefix}-gold)" stroke="#fff2af" stroke-width="1.5"/>
    <path d="M100 22 117 43 136 30 137 67Q138 102 100 134Q62 102 63 67L64 30 83 43Z" fill="#283957" stroke="#82421f" stroke-width="4"/>
    <path d="M68 49 96 60 100 126Q61 86 68 49M132 49 104 60 100 126Q139 86 132 49" fill="url(#${prefix}-metal)"/>
    <path d="M100 26 139 66 100 122 61 66Z" fill="url(#${prefix}-gold)" stroke="#fff0b4" stroke-width="2"/>
    <path d="M100 36 129 67 100 110 71 67Z" fill="url(#${prefix}-stone)" stroke="#834521" stroke-width="3"/>
    <path d="M100 37V99L72 67Z" fill="${light}" fill-opacity=".45"/>
    <path d="M100 108 72 67 91 79 128 67Z" fill="${dark}" fill-opacity=".65"/>
    <path d="M100 37 86 61 73 67Z" fill="#fffbed"/>
    <path d="M100 37 128 67 109 59Z" fill="${mid}"/>
    <use href="#${prefix}-spark" transform="translate(100 69) scale(1.25 1.8)"/>
    <use href="#${prefix}-spark" transform="translate(57 18)"/><use href="#${prefix}-spark" transform="translate(166 88) scale(.66)"/>
  </svg>`
}
