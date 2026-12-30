import * as T from 'three'
import type { Signature, Skin } from '../sim/types.ts'
import { coatings, palette } from './coatings.ts'
import { printShader } from './coatings-print.ts'
import { signatureFinishes, signatureShader } from './signature-finish.ts'

// The two tables are in shader selector order. Zero stays the untouched body.
// Keep the program identical for every look, including the first bare preview.
const prints = Object.keys(coatings)
const signatures = Object.keys(signatureFinishes)
const varyings = `
  varying vec4 vCoatPoint;
  varying vec2 vCoatMask;
`

const bindSpace = /* glsl */ `
  #ifdef MH_SCULPTED
    vCoatPoint = vec4(originalPoint, originalNormal.z);
  #else
    vCoatPoint = vec4(position, normal.z);
  #endif
  vCoatPoint.y -= uCoatBounds.x;
  vCoatPoint.xyz *= uCoatBounds.y;
  vCoatMask = coatMask;
`

const coating = /* glsl */ `
  uniform int uCoatKind, uSigKind;
  uniform bool uCoatMai;
  uniform vec3 uCoatLow, uCoatHigh, uCoatAccent, uCoatDetail, uCoatSurface;
  uniform vec3 uSigLow, uSigHigh, uSigDetail, uSigInlay, uSigSurface;
  ${printShader}
  ${signatureShader}

  // Standalone tints still use their original vertex colours. A signature
  // needs the clean base under its inlay, so reconstruct its tint here.
  vec3 coatTint(vec3 c) {
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    if (uCoatMai) return uCoatLow * (hi * 7.);
    float amount = .93 * smoothstep(.09, .42, hi) * smoothstep(.09, .36, hi - lo);
    return mix(c, mix(uCoatLow * hi, vec3(1.), .34 * lo), amount);
  }

  void applyCoat(inout vec3 base, inout vec3 response) {
    if (uCoatKind == 0 && uSigKind == 0) return;
    vec3 pigment = base;
    vec3 finishValue = uCoatSurface;
    if (uCoatKind > 0) pigment = coatPrint(vCoatPoint.xyz, vCoatPoint.w) * vCoatMask.y;
    if (uCoatKind < 0) pigment = coatTint(base);
    if (uSigKind != 0) {
      vec3 field;
      float inlay = coatSignature(vCoatPoint.xyz, field);
      pigment = mix(field * vCoatMask.y, pigment, uCoatKind == 0 ? 0. : .72);
      finishValue = mix(uSigSurface, finishValue, uCoatKind > 0 ? .72 : 0.);
      pigment = mix(pigment, uSigInlay, inlay);
      finishValue = mix(finishValue, vec3(.17, .10, .86), inlay);
    }
    // Coverage comes last. Derivatives above must see the whole pixel quad
    // even at a marking, a joint or the soft boundary of Dog's bib.
    base = mix(base, pigment, vCoatMask.x);
    response = mix(response, finishValue, vCoatMask.x);
  }
`

export function bindCoating(mesh: T.SkinnedMesh, skin: Skin, signature?: Signature) {
  const material = mesh.material as T.MeshStandardMaterial
  const motif = signature && signatureFinishes[signature]
  const bounds = new T.Vector2()
  const uniforms = {
    uCoatBounds: { value: bounds },
    uCoatMai: { value: mesh.userData.role === 'mai' },
    uCoatKind: { value: 0 },
    uCoatLow: { value: new T.Color() },
    uCoatHigh: { value: new T.Color() },
    uCoatAccent: { value: new T.Color() },
    uCoatDetail: { value: new T.Color() },
    uCoatSurface: { value: new T.Vector3() },
    uSigKind: { value: signature ? signatures.indexOf(signature) + 1 : 0 },
    uSigLow: { value: new T.Color(motif?.low) },
    uSigHigh: { value: new T.Color(motif?.high) },
    uSigDetail: { value: new T.Color(motif?.detail) },
    uSigInlay: { value: new T.Color(motif?.inlay) },
    uSigSurface: { value: new T.Vector3(motif?.roughness, motif?.scatter, motif?.polish) },
  }
  function select(next: Skin) {
    material.userData.coatKey = next + '/' + (signature ?? '')
    uniforms.uCoatKind.value = prints.indexOf(next) + 1
    if (uniforms.uCoatKind.value) {
      const print = coatings[next as keyof typeof coatings]
      uniforms.uCoatLow.value.copy(print.low)
      uniforms.uCoatHigh.value.copy(print.high)
      uniforms.uCoatAccent.value.copy(print.accent)
      uniforms.uCoatDetail.value.copy(print.detail)
      uniforms.uCoatSurface.value.set(print.roughness, print.scatter, print.polish)
    } else if (signature && next !== 'classic') {
      uniforms.uCoatKind.value = -1
      uniforms.uCoatLow.value.setHex(palette[next as keyof typeof palette])
    }
  }
  select(skin)
  const base = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-coat'
  material.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      varyings +
      'attribute vec2 coatMask; uniform vec2 uCoatBounds;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bindSpace)
    shader.fragmentShader =
      varyings +
      coating +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\napplyCoat(diffuseColor.rgb, surface);',
      )
  }
  return { bounds, select }
}
