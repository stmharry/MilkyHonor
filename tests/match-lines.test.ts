import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('match commentary and hero recordings stay focused on play and character', () => {
  const root = 'src/broadcast'
  const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(root, f))
  sources.push('src/art/voices.ts')
  assert.ok(sources.includes(join(root, 'copy', 'specialists.ts')))
  const retired = [
    /手[搖摇]|[飲饮]料|吸管|封膜|杯|[點点][單单]|取餐|冰[塊块]|去冰|加冰|[補补][個个]冰|糖|珍珠|珍奶|外[帶带]|收[銀银]|[發发]票|[號号][碼码]牌|茶[店摊攤]|奶[蓋盖]/,
    /\b(?:bubble[ -]?tea|boba|tea (?:shop|stand|break)|straws?|cups?|lids?|ice|iced|receipts?|sugar|take[ -]?(?:out|away)|sealers?|till|cashier|register|milkshake|tapioca)\b/i,
    /['"`][^\n]*?\borders?\b/i,
  ]
  for (const path of sources) {
    const lines = readFileSync(path, 'utf8').split('\n')
    for (const pattern of retired) {
      const i = lines.findIndex((line) => pattern.test(line.split('//')[0]))
      assert.equal(i, -1, path + ':' + (i + 1) + ' ' + lines[i])
    }
  }
})
