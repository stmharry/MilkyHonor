import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Hero } from '../src/art/hero.ts'
import { makeActor } from '../src/art/index.ts'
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
      assert.match(vertexShader, /surface=finish;/)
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

test('bare frog rigs keep material roughness at either detail and leave both corneas independent', () => {
  for (const pink of [false, true]) {
    const hero = new Hero(pink)
    for (const compact of [false, true]) {
      hero.detail(compact)
      assert.equal(hero.mesh.geometry.hasAttribute('finish'), false)
      assert.equal(hero.material.roughness, 0.718)
      assert.match(shaderFor(hero.material).fragmentShader, /if\(surface\.y\+surface\.z==0\.\) roughnessFactor=roughness;/)
    }
    for (const eye of hero.eyes) {
      const dome = eye.children[0] as T.Mesh
      const shader = shaderFor(dome.material as T.Material)
      assert.doesNotMatch(shader.vertexShader, /attribute vec3 finish/)
      assert.ok(shader.uniforms.gaze)
    }
  }
})
