import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from 'postcss'

const sheets = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.css'))
  .sort()
  .map((file) => ({ file, sheet: parse(readFileSync('src/' + file, 'utf8'), { from: file }) }))
const system = 'ui/system.css'
const tokens = new Set<string>()
sheets
  .find(({ file }) => file === system)!
  .sheet.walkDecls(/^--ui-/, ({ prop }) => {
    tokens.add(prop)
  })

test('blur and indirect backdrop filters must explicitly exclude the live battle', () => {
  for (const { file, sheet } of sheets) {
    sheet.walkDecls(/^(?:-webkit-)?backdrop-filter$/i, (decl) => {
      if (!/\b(?:blur|var|url)\s*\(/i.test(decl.value)) return
      const at = file + ':' + decl.source?.start?.line + ' ' + decl.toString()
      const rule = decl.parent
      assert(rule?.type === 'rule', at)
      // Check every selector, including grouped ::backdrops and @supports.
      // A later cascade override can lose to a more specific battle rule.
      for (const selector of rule.selectors)
        assert(selector.startsWith(":where(body:not([data-page='battle'])) "), at + ' on ' + selector)
    })
  }
})

test('UI tokens have a single definition and feature sheets use the correct names', () => {
  for (const { file, sheet } of sheets) {
    sheet.walkDecls((decl) => {
      const { prop, value } = decl
      const at = file + ':' + decl.source?.start?.line
      assert.notEqual(prop, '--brass', at + ' use --ui-brass-grad for the gradient')
      assert.doesNotMatch(value, /var\(\s*--brass\b/, at)
      if (prop === '--edge') {
        assert.equal(file, system, at + ' --edge is the shared color alias')
        assert.equal(value, 'var(--ui-gold)', at)
      }
      // The transparent wardrobe fits the stage to its own measured inset.
      if (
        prop.startsWith('--ui-') &&
        !(prop === '--ui-modal-inset' && file === 'meta/portrait-wardrobe.css')
      ) {
        assert.equal(file, system, at + ' move ' + prop + ' into the shared system')
      }
      for (const [, name] of value.matchAll(/var\(\s*(--ui-[\w-]+)/g)) {
        assert(tokens.has(name), at + ' undefined ' + name)
      }
    })
  }
})

const artwork = /^(?:art\/|broadcast\/|ui\/(?:hud\/|(?:hud|control|bridge-art|outcome)\.css$))/
const corner = /^(?:0|50%|[468]px|999px|inherit|var\(--ui-(?:badge-|panel-|pill-)?radius\))$/

test('feature CSS uses shared paint and corner sizes for new declarations', () => {
  // Spend each pre-existing literal at most once in its original sheet. This
  // also works in source archives and in CI without a Git base or worktree.
  const legacy: Record<string, string[]> = JSON.parse(readFileSync('tests/ui-legacy-paint.json', 'utf8'))
  const errors: string[] = []
  for (const { file, sheet } of sheets) {
    if (file === system || artwork.test(file)) continue
    const allowed = legacy[file] ?? []
    sheet.walkDecls((decl) => {
      const { prop, value } = decl
      const check = (literal: string) => {
        const i = allowed.indexOf(literal)
        if (i === -1) errors.push(file + ':' + decl.source?.start?.line + ' ' + prop + ': ' + literal)
        else allowed.splice(i, 1)
      }
      for (const hex of value.match(/#[\da-f]{3,8}\b/gi) ?? []) check(hex.toLowerCase())
      if (!/^border-(?:[\w-]+-)?radius$/.test(prop)) return
      if (
        value === '50% 50% 10% 50%' &&
        decl.parent?.type === 'rule' &&
        decl.parent.selector.endsWith(' .dye')
      )
        return
      if (!value.split(/[\s/]+/).every((v) => corner.test(v))) check(value)
    })
  }
  assert.deepEqual(errors, [], 'Use shared tokens in src/ui/system.css.\n' + errors.join('\n'))
})

test('browser focus has no outline and controller navigation keeps its own cursor', () => {
  let reset = false
  let cursor = false
  for (const { file, sheet } of sheets) {
    sheet.walkRules((rule) => {
      rule.walkDecls(/^outline(?:-style|-width)?$/, (decl) => {
        if (rule.selector.includes('[data-pad-focus]')) {
          if (rule.selector.includes('body.pad-nav') && decl.value.includes('solid')) cursor = true
          return
        }
        if (!rule.selector.includes(':focus')) return
        assert.match(decl.value, /^(?:none|0(?:px)?)$/, file + ' ' + rule.selector)
        if (file === system && rule.selector === ':focus' && decl.prop === 'outline') reset = true
      })
    })
  }
  assert(reset, 'The shared reset must also cover autofocus on dialog headings')
  assert(cursor, 'Controller navigation needs a visible cursor independent of browser focus')
})
