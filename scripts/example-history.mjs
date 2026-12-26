// Synthetic completed games for the loopback desk and layout rehearsals only.
import assert from 'node:assert/strict'
import { MatchHistory } from '../server/history.ts'
import { saveMatch } from '../server/history-match.ts'
import { Tape } from '../server/tape.ts'
import { Game } from '../src/sim/game.ts'
import { HERO_IDS, LANES } from '../src/sim/types.ts'

export function exampleHistory(count = 16) {
  const history = new MatchHistory(null)
  const names = [
    '阿水',
    '星光',
    '青蛙隊長',
    '飛羽',
    '豆奶研究員',
    '珊瑚',
    'Little Moon',
    '觀星人',
    '達陣先生',
    'Zephyr',
    '🌊 長名字測試一二三四五六七八九十',
    '乖寶寶',
    '島嶼',
  ]
  const latest = Date.now()
  function record(i) {
    const mode = i % 4 === 3 ? 'duel' : 'classic'
    const players = Array.from({ length: mode === 'duel' ? 2 : 10 }, (_, n) => ({
      name: n === 0 ? names[i % 3] : names[((3 + i + n) % 10) + 3],
      team: n >= (mode === 'duel' ? 1 : 5) ? 1 : 0,
      lane: LANES[n % 5],
      hero: HERO_IDS[(i + n) % HERO_IDS.length],
      spell: 'flash',
    }))
    const g = new Game({ mode, players, seed: i + 2 })
    const tape = new Tape()
    const w = g.world
    const mark = (sec) => {
      w.time = sec
      w.tick = sec * 20
    }
    const capture = () => tape.capture(w, w.time * 1000)
    const [star] = w.roster
    star.items = ['knife', 'axe']
    capture()
    for (let j = 1; j < 15; j++) {
      mark(j * 17)
      for (const u of w.roster) {
        u.score.earned += 135 + ((j + u.id) % 6) * 15 + ((u.team + j) % 4 === 0 ? 180 : 0)
        u.score.damage += 108 + u.id * 19
        u.score.taken += 137 + u.id * 21
      }
      star.score.damage += 1480 + i * 50
      if (j === 10)
        g.down(
          w.units.find((u) => u.team === 1 && u.kind === 'tower'),
          star,
        )
      capture()
    }
    let t = w.time
    for (const foe of w.roster.filter((p) => p.team === 1).slice(0, i % 3 === 0 ? 5 : 2)) {
      mark(++t)
      g.down(foe, star)
      capture()
    }
    mark(t + 3)
    g.down(
      w.units.find((u) => u.team === 1 && u.kind === 'crystal'),
      star,
    )
    capture()
    const result = saveMatch(w, tape.finalTimeline, new Set(g.players), latest - (i + 1) * 7)
    assert(result)
    history.add(result)
    assert.equal(history.matches.length, i + 1)
  }

  for (let i = 0; i < count; i++) record(i)
  return history
}
