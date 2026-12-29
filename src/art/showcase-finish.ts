import * as T from 'three'

type Shader = Parameters<T.Material['onBeforeCompile']>[0]
const textiles = new Set(['exam', 'chef', 'bandage', 'wings', 'bowtie', 'cape'])

// The joints are in a different order on each rig. Use bind coordinates so
// the contact tint stays in the folds through a salute, blink or turn.
function landmarks(mesh: T.SkinnedMesh, shader: Shader) {
  const { bones, boneInverses } = mesh.skeleton
  function anchor(names: RegExp, radius: number, lift = 0) {
    const index = bones.findIndex((b) => names.test(b.name))
    if (index < 0) return new T.Vector4(0, 0, 0, 0)
    const p = new T.Vector3().setFromMatrixPosition(boneInverses[index].clone().invert())
    return new T.Vector4(p.x, p.y + lift, p.z, radius)
  }
  shader.uniforms.studioNeck = { value: anchor(/^head$/, 0.37, 0.16) }
  shader.uniforms.studioArm = {
    value: anchor(/^(arm|shoulder|wing|paddle)\.1$/, 0.19, -0.12),
  }
  shader.uniforms.studioEar = {
    value: anchor(/^(ear|point|sail|fan)\.1$/, 0.16, 0.06),
  }
  // Egg's eyes are fixed relief on the shell. Tea and Dog have closed lids.
  shader.uniforms.studioLens = {
    value: anchor(/^blink\.1$/, mesh.name === 'egg' ? 0.115 : 0),
  }
  shader.uniforms.studioEyes = {
    value: ['blink.-1', 'blink.1', 'gaze.-1', 'gaze.1'].map((name) =>
      mesh.name === 'tea' ? -1 : bones.findIndex((b) => b.name === name),
    ),
  }
}

const contacts = `
  uniform vec4 studioNeck, studioArm, studioEar, studioLens, studioEyes;
  float shelter(vec3 p, vec3 n, vec4 center) {
    vec3 d = center.xyz - p;
    float d2 = max(dot(d,d), .0001);
    float facing = dot(n,d)*inversesqrt(d2);
    return smoothstep(-.28,.86,facing)*min(1.,center.w*center.w/d2);
  }
`
const sampleContacts = `
  vec3 foldedPoint = vec3(abs(position.x),position.yz);
  vec3 foldedNormal = vec3(sign(position.x)*normal.x,normal.yz);
  studioShade = .16*shelter(foldedPoint,foldedNormal,studioNeck)
              + .19*shelter(foldedPoint,foldedNormal,studioArm)
              + .15*shelter(foldedPoint,foldedNormal,studioEar);
  // Occlusion from the floor fades up each toe, including the inner walls.
  studioShade += .18*(1.-smoothstep(.01,.16,position.y))*(1.-max(normal.y,0.));
  studioEye = any(equal(vec4(skinIndex.x),studioEyes)) ||
              distance(foldedPoint,studioLens.xyz)<studioLens.w ? 1. : 0.;
`

// Interpolate eight lattice samples. Fade the nap to its mean before a
// pixel spans a cell, including the foreshortened side of a turning sleeve.
const grain = `
  float nap(vec3 p, float fiber) {
    float width = max(length(dFdx(p)),length(dFdy(p)));
    if(fiber<=0. || width>=.94) return 0.;
    vec3 cell = floor(p);
    vec3 f = smoothstep(vec3(0.),vec3(1.),fract(p));
    vec4 h = dot(cell,vec3(1.,113.,317.))+vec4(0.,1.,113.,114.);
    vec4 a = fract(sin(h)*4375.13);
    vec4 b = fract(sin(h+317.)*4375.13);
    vec4 layer = mix(a,b,f.z);
    vec2 row = mix(layer.xy,layer.zw,f.y);
    return fiber*(mix(row.x,row.y,f.x)-.5)*(1.-smoothstep(.31,.94,width));
  }
`

const body = `
  float polish = surface.z*coverage;
  float scatter = mix(.46,surface.y,coverage);
  if(surface.y+surface.z==0.) scatter = .46;
  // Mai's guard hairs use the smoother hair finish, with a shorter nap.
  float hair = smoothstep(.5,.52,scatter)*(1.-smoothstep(.53,.58,scatter));
  float fiber = smoothstep(.54,.72,roughnessFactor)*smoothstep(.51,.62,scatter);
  fiber = max(fiber,.72*hair);
  // Shell scatters like fur but has a smooth, glazed surface. Ink stays matte.
  float shell = smoothstep(.65,.74,scatter)*(1.-smoothstep(.53,.62,roughnessFactor));
  float glaze = max(.24*shell,.43*smoothstep(.16,.49,polish));
  glaze *= 1.-.81*hair;
  metalnessFactor = max(metalnessFactor,.78*smoothstep(.74,.87,polish));
`
const fitting = `
  float fiber = studioCloth;
  float scatter = .55*fiber;
  float glaze = .32*(1.-fiber)*(1.-smoothstep(.3,.56,roughnessFactor));
  roughnessFactor = mix(roughnessFactor,.72,fiber);
  metalnessFactor *= 1.-fiber;
`
const lighting = `
  float fleck = nap(studioPoint,fiber);
  diffuseColor.rgb *= 1.+.19*fleck;
  roughnessFactor = mix(max(.29,roughnessFactor+.09*fleck),.26,studioEye);
  #include <lights_physical_fragment>
  material.clearcoat *= mix(glaze*(1.-metalnessFactor),.42,studioEye);
`
const response = `
  #include <aomap_fragment>
  float rim = 1.-saturate(dot(normal,geometryViewDir));
  float soft = scatter*(1.-metalnessFactor)*(1.-studioEye);
  float wrap = .032;
  #if NUM_DIR_LIGHTS > 0
    wrap += .095*smoothstep(-.54,.47,dot(normal,directionalLights[0].direction));
  #endif
  reflectedLight.indirectDiffuse += diffuseColor.rgb*soft*vec3(1.,.84,.73)*(wrap+.17*rim*rim);
  reflectedLight.indirectDiffuse *= 1.-studioShade;
  reflectedLight.directDiffuse *= 1.-.52*studioShade;
  // Keep the real key and softbox reflections, with a soft limit on the
  // punctual highlight so a turning gold inlay cannot flash white.
  reflectedLight.directSpecular /= 1.+max3(reflectedLight.directSpecular)*mix(1.65,5.,studioEye);
  clearcoatSpecularDirect /= 1.+3.*max3(clearcoatSpecularDirect);
  reflectedLight.indirectSpecular *= (1.-studioShade)*(1.-.14*studioEye);
`

/** Apply after dressing. Actor materials are private and disposed by the
 * actor. Geometry and its packed finish can be leased by a battle copy. */
export function finishShowcase(mesh: T.Mesh): void {
  for (const material of [mesh.material].flat()) {
    if (!(material instanceof T.MeshStandardMaterial) || material.defines?.SHOWCASE) continue
    const base = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    const skinned = mesh instanceof T.SkinnedMesh
    const eye = key === 'rose-eyes' || key === 'gold-eyes'
    material.defines = { ...material.defines, SHOWCASE: 1, USE_CLEARCOAT: 1 }
    material.customProgramCacheKey = () => (skinned || eye ? 'showcase-' + key : 'showcase-fitting')
    material.onBeforeCompile = function (shader, renderer) {
      base.call(this, shader, renderer)
      if (skinned) landmarks(mesh, shader)
      shader.uniforms.studioCloth = { value: Number(textiles.has(mesh.name)) }
      shader.uniforms.studioDensity = { value: 83 * mesh.scale.x }
      shader.uniforms.clearcoat = { value: 1 }
      shader.uniforms.clearcoatRoughness = { value: 0.235 }
      const varyings = 'varying vec3 studioPoint; varying float studioShade, studioEye;\n'
      shader.vertexShader =
        varyings +
        'uniform float studioDensity;\n' +
        (skinned ? contacts : '') +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          studioPoint = position*studioDensity;
          ${skinned ? sampleContacts : `studioShade = 0.; studioEye = ${eye ? '1.' : '0.'};`}
        `,
        )
      shader.fragmentShader =
        varyings +
        'uniform float studioCloth;\n' +
        grain +
        shader.fragmentShader
          .replace('#include <lights_physical_fragment>', (skinned ? body : fitting) + lighting)
          .replace('#include <aomap_fragment>', response)
    }
    material.needsUpdate = true
  }
}
