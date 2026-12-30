import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Hero } from '../src/art/hero.ts'
import { makeActor } from '../src/art/index.ts'
import { finishSculpt } from '../src/view/sculpt-finish.ts'
import { enamelBody } from '../src/view/sunlight.ts'

function shaderFor(material: T.Material) {
  const shader = { ...T.ShaderLib.standard, uniforms: {} } as Parameters<T.Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  return shader
}

test('body finishes drive standard lighting before face paint and field concealment', () => {
  for (const id of ['frog', 'powder', 'little', 'dog'] as const) {
    const actor = makeActor(id)
    const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    assert.ok(mesh.material instanceof T.MeshStandardMaterial)
    const gallery = shaderFor(mesh.material)
    const cover = enamelBody(actor.root)
    const field = shaderFor(mesh.material)
    assert.equal(field.uniforms.leafShade, cover)
    for (const shader of [gallery, field]) {
      const { vertexShader, fragmentShader } = shader
      assert.equal(vertexShader.match(/attribute vec3 finish;/g)?.length, 1)
      assert.match(vertexShader, /vFinish=finish;/)
      assert.match(fragmentShader, /vec3 surface=vFinish;[\s\S]+applyCoat\(diffuseColor\.rgb, surface\);/)
      assert.match(fragmentShader, /float roughnessFactor=surface\.x;/)
      const gate = fragmentShader.match(
        /float metalnessFactor=mix\(metalness,([.\d]+),coverage\*smoothstep\(([.\d]+),([.\d]+),surface\.z\)\);/,
      )
      assert.ok(gate)
      const [, metal, start, end] = gate.map(Number)
      assert.ok(metal >= 0.85 && metal <= 1)
      assert.ok(Math.round(0.857 * 255) / 255 < start && start < end && end <= Math.round(0.98 * 255) / 255)
      assert.doesNotMatch(fragmentShader, /#include <(?:roughness|metalness)map_fragment>/)
      const lighting = fragmentShader.indexOf('#include <lights_physical_fragment>')
      const reflection = fragmentShader.indexOf('reflect(-geometryViewDir,normal)')
      assert.ok(fragmentShader.indexOf('float metalnessFactor') < lighting && lighting < reflection)
      if (id === 'frog' || id === 'powder') {
        assert.match(fragmentShader, /float paper=[\s\S]+float coverage=1\.-paper;/)
        assert.ok(reflection < fragmentShader.indexOf('float lipY='))
      }
      if (id === 'little') assert.match(fragmentShader, /mix\(inkColor/)
      if (shader === field) assert.ok(reflection < fragmentShader.indexOf('if (leafShade'))
    }
    actor.dispose()
  }
})

test('a sculpted turntable keeps one set of coating uniforms through palette swaps and the clay blend', () => {
  const texture = new T.Texture()
  for (const id of ['rooster', 'frog', 'powder', 'little', 'mai'] as const) {
    const actor = makeActor(id, {}, 'showcase')
    const mesh = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    assert.ok(mesh.material instanceof T.MeshStandardMaterial)
    const { geometry, material } = mesh
    const blend = { value: 0 }
    finishSculpt(material, texture, texture, 1, blend)
    const { uniforms, vertexShader, fragmentShader } = shaderFor(material)
    assert.match(vertexShader, /#ifdef MH_SCULPTED\s+vCoatPoint = vec4\(originalPoint, originalNormal.z\);/)
    assert.match(vertexShader, /vCoatPoint = vec4\(position, normal.z\);/)
    assert.match(vertexShader, /vCoatPoint.y -= uCoatBounds.x;\s+vCoatPoint.xyz \*= uCoatBounds.y;/)
    const applied = fragmentShader.indexOf('applyCoat(diffuseColor.rgb, surface)')
    assert.ok(applied > fragmentShader.indexOf('#include <color_fragment>'))
    assert.ok(applied < fragmentShader.indexOf('float roughnessFactor=surface.x;'))
    if (id === 'frog' || id === 'powder') assert.ok(applied < fragmentShader.indexOf('float paper='))
    if (id === 'little') assert.ok(applied < fragmentShader.indexOf('mix(inkColor'))
    const version = material.version
    for (const [skin, expected, amount] of [
      ['cow', 7, 0],
      ['cyber', 8, 0.5],
      ['classic', 0, 1],
    ] as const) {
      blend.value = amount
      assert.equal(actor.recoat?.(skin), true)
      assert.equal(uniforms.uCoatKind.value, expected)
      assert.equal(uniforms.clayMix.value, amount)
      assert.deepEqual(uniforms.uCoatBounds.value, geometry.userData.coatBounds)
      assert.equal(material.version, version)
      assert.equal(mesh.geometry, geometry)
    }
    assert.equal(actor.recoat?.('mint'), false)
    actor.dispose()
    assert.equal(actor.recoat?.('ink'), false)
  }
  texture.dispose()
})

test('bare frog rigs keep material roughness at either detail and leave both corneas independent', () => {
  for (const pink of [false, true]) {
    const hero = new Hero(pink)
    for (const compact of [false, true]) {
      hero.detail(compact)
      assert.equal(hero.mesh.geometry.hasAttribute('finish'), false)
      assert.equal(hero.material.roughness, 0.718)
      assert.match(
        shaderFor(hero.material).fragmentShader,
        /if\(surface\.y\+surface\.z==0\.\) roughnessFactor=roughness;/,
      )
    }
    for (const eye of hero.eyes) {
      const dome = eye.children[0] as T.Mesh
      const shader = shaderFor(dome.material as T.Material)
      assert.doesNotMatch(shader.vertexShader, /attribute vec3 finish/)
      assert.ok(shader.uniforms.gaze)
    }
  }
})
