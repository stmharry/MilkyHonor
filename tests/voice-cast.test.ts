import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCast, digest, engine, type Role } from '../scripts/voice-cast.ts'
import { HERO_IDS, type HeroId } from '../src/sim/types.ts'
import { voiceLines, VOICE_CUES } from '../src/art/voices.ts'
import { fishText } from '../server/fish-text.ts'

function withCast(
  run: (heroes: Record<HeroId, Role>, directory: string, read: () => ReturnType<typeof readCast>) => void,
) {
  const directory = mkdtempSync(join(tmpdir(), 'cast-'))
  try {
    const path = join(directory, 'plan.json')
    const heroes = Object.fromEntries(
      HERO_IDS.map((hero, i) => [
        hero,
        {
          speaker: { reference_id: (i + 1).toString(16).padStart(32, '0') },
          pitch: 1,
          pace: 1,
          lines: { ...voiceLines[hero] },
          tags: { select: 'excited', ultimate: 'urgent', kill: 'calm' },
        },
      ]),
    ) as Record<HeroId, Role>
    run(heroes, directory, () => {
      writeFileSync(
        path,
        JSON.stringify({
          model: engine,
          heroes,
          direct: [{ path: 'effect.wav', license: 'CC0', sha256: digest('tail') }],
        }),
      )
      return readCast(path)
    })
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

test('a private cast needs one distinct voice per hero and the matching transcript before recording', () => {
  withCast((heroes, _, read) => {
    const takes = read()
    assert.equal(takes.size, 51)
    assert.equal(new Set([...takes.values()].map((t) => t.key)).size, 51)
    for (const hero of HERO_IDS)
      for (const cue of VOICE_CUES) {
        const body = JSON.parse(takes.get(hero + '/' + cue)!.body)
        assert.equal(body.reference_id, heroes[hero].speaker.reference_id)
        assert.equal(body.text, '[' + heroes[hero].tags[cue] + '] ' + fishText(voiceLines[hero][cue]))
      }
    const ref = heroes.trickster.speaker.reference_id
    heroes.trickster.speaker.reference_id = ''
    assert.throws(read, /voice for trickster/)
    heroes.trickster.speaker.reference_id = heroes.frog.speaker.reference_id
    assert.throws(read, /duplicate voice/)
    heroes.trickster.speaker.reference_id = ref
    heroes.trickster.lines.kill = '過期了！'
    assert.throws(read, /transcript/)
  })
})

test('soy uses the requested name, clean Han captions and a restrained S3 read for all three lines', () => {
  assert.equal(engine, 's3-pro')
  assert.deepEqual(voiceLines.soy, {
    select: '我是豆奶，請問有什麼可以幫您？',
    ultimate: '最直白、最直接、一針見血！',
    kill: '對不起，剛才編錯了，下次還敢！',
  })
  withCast((_, __, read) => {
    const takes = read()
    for (const cue of VOICE_CUES) {
      const body = JSON.parse(takes.get('soy/' + cue)!.body)
      assert.equal(body.temperature, 0.74)
      assert.equal(body.top_p, 0.85)
    }
  })
})

test('recording keys reuse speech across pitch changes and distinguish acting, pace and speaker', () => {
  withCast((heroes, _, read) => {
    const key = () => read().get('cat/kill')!.key
    const first = key()
    heroes.cat.pitch = 1.11
    assert.equal(key(), first)
    heroes.cat.tags.kill = 'amused'
    const acted = key()
    heroes.cat.pace = 1.09
    const faster = key()
    heroes.cat.speaker.reference_id = 'a'.repeat(32)
    assert.equal(new Set([first, acted, faster, key()]).size, 4)
    heroes.cat.pace = 0
    assert.throws(read, /pace/)
  })
})

test('masters and local takes need their original bytes, and only verified CC0 tails are accepted', () => {
  withCast((heroes, dir, read) => {
    const audio = { path: 'demo.mp3', sha256: digest('original') }
    heroes.frog.mastered = { select: audio }
    heroes.rooster.local = { ultimate: audio }
    heroes.rooster.optionalTail = { ultimate: 'effect.wav' }
    writeFileSync(join(dir, 'effect.wav'), 'tail')
    assert.throws(read, /private audio/)
    writeFileSync(join(dir, 'demo.mp3'), 'original')
    const takes = read()
    assert.equal(takes.get('frog/select')!.mastered!.toString(), 'original')
    assert.equal(takes.get('rooster/ultimate')!.local!.toString(), 'original')
    assert.equal(takes.get('rooster/ultimate')!.tail!.toString(), 'tail')
    heroes.frog.optionalTail = { select: 'effect.wav' }
    assert.throws(read, /cannot be edited/)
    delete heroes.frog.optionalTail
    heroes.rooster.optionalTail.ultimate = 'unscreened.wav'
    assert.throws(read, /Unverified tail/)
    delete heroes.rooster.optionalTail
    writeFileSync(join(dir, 'demo.mp3'), 'changed')
    assert.throws(read, /private audio/)
  })
})
