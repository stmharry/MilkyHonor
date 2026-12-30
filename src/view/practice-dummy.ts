import * as T from 'three'
import type { Actor } from '../art/index.ts'
import type { Side } from '../sim/types.ts'
import { applyPieceFinish } from './pieces/finish.ts'
import { brass, gold, ink, ivory, Part, red, Sculpt, sides } from './pieces/sculpt.ts'

const walnut = 0x613125, cedar = 0xb66432, honey = 0xe2994f
const jade = 0x239363, leaf = 0x83c943

function foot(p: Part) {
  // A heavy, chamfered stump with end grain and a bolted pivot socket.
  p.loft(walnut, [[0, 0], [0, .61], [.06, .71], [.19, .71], [.26, .65]], 12, true)
  p.band(brass, .1, .72, .055)
  p.loft(honey, [[.26, .65], [.268, .6], [.268, 0]], 12)
  p.loft(cedar, [[.269, .57], [.269, .54]], 12)
  p.around(6, .47, (stud) => {
    stud.band(walnut, .277, .083, .02, 8)
    stud.band(gold, .294, .065, .046, 6)
  })
  p.loft(walnut, [[.26, .39], [.33, .36], [.47, .28]], 12, true)
  p.band(brass, .45, .31, .09)
}

function mast(p: Part) {
  p.loft(cedar, [[.42, .234], [.55, .24], [1.55, .207], [1.59, 0]], 10, true)
  p.band(walnut, .79, .253, .26)
  for (const y of [.71, .8, .89]) p.band(red.mid, y, .286, .098)
  // Two uneven sash ends emerge below the board, clear of the painted rings.
  const knot = p.at(.18, .79, .21, .48)
  for (const s of sides) {
    const tail = knot.at(0, 0, 0, 0, -.43, s * .44)
    const end = s === 1 ? -.52 : -.38
    tail.loft(s === 1 ? red.mid : red.deep, [
      [end, .114, .039], [end + .12, .1, .044], [-.12, .076, .05], [0, .05, .04],
    ])
    tail.loft(gold, [[end + .045, .112, .045], [end + .08, .109, .046]])
  }
  knot.oval(red.mid, 0, 0, 0, .155, .135, .11)
  knot.gem(gold, 0, 0, .093, .091, .091, .051, 4)
}

function target(p: Part) {
  // Local +Y is the face normal. The paint meets edge to edge on a single
  // plane so the rings stay crisp even at a distance.
  p.loft(cedar, [[-.22, 0], [-.22, .63], [-.17, .735], [.08, .735], [.13, .695]], 24, true)
  p.loft(walnut, [[-.115, .74], [-.068, .74]], 24)
  p.loft(brass, [[.064, .74], [.11, .74], [.153, .687], [.153, .631]], 32)
  p.loft(walnut, [[.153, .631], [.147, .602]], 32)
  p.around(8, .666, (rivet) => rivet.oval(gold, 0, .15, 0, .035, .025, .035), Math.PI / 8)
  const rings = [.602, .49, .377, .263, .15, 0]
  for (let i = 1; i < rings.length; i++) {
    p.loft(i % 2 ? 0xdc2520 : ivory, [[.147, rings[i - 1]], [.147, rings[i]]], 40)
  }

  // Carved frog brow. The green sockets break the round silhouette and
  // the straight lids keep the expression unmoved even on a direct hit.
  const frog = p.surface('lacquer')
  frog.oval(jade, 0, .117, -.635, .495, .105, .13, 0, 16)
  p.oval(ink, 0, .218, -.599, .146, .024, .032)
  for (const s of sides) {
    const eye = p.at(.332 * s, .123, -.645)
    eye.surface('lacquer').oval(jade, 0, 0, 0, .231, .16, .227, 0, 16)
    eye.oval(ivory, 0, .093, 0, .176, .099, .165, 0, 16)
    eye.oval(ink, -.014 * s, .186, .015, .07, .027, .074, 0, 12)
    eye.surface('lacquer').oval(leaf, 0, .15, -.09, .18, .078, .092, 0, 12)
    eye.oval(ink, 0, .203, -.022, .163, .022, .022)
  }
}

/** One battle mesh, with the timber above the socket on a separate bone. */
export function makePracticeDummy(team: Side): Actor {
  const sculpt = new Sculpt()
  foot(new Part(sculpt))
  const post = new Part(sculpt, 1)
  mast(post)
  target(post.at(0, 1.56, 0, 0, .66))

  const { geometry } = sculpt.finish()
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  applyPieceFinish(material)
  const mesh = new T.SkinnedMesh(geometry, material)
  const base = new T.Bone(), pivot = new T.Bone()
  pivot.position.y = .45
  base.add(pivot)
  mesh.add(base)
  mesh.bind(new T.Skeleton([base, pivot]))
  mesh.boundingSphere = geometry.boundingSphere!.clone()
  mesh.boundingSphere.radius += .22
  mesh.castShadow = mesh.receiveShadow = true
  const root = new T.Group()
  root.name = 'practice-dummy'
  root.add(mesh)

  let disposed = false
  return {
    root,
    height: geometry.boundingBox!.max.y,
    accessories: [],
    detail() {}, // The same compact mesh serves both detail levels.
    animate(_dt, pose) {
      if (disposed) return
      // A fixed target faces the trainee's camera regardless of combat yaw.
      mesh.rotation.y = (team === 1 ? 0 : Math.PI) - root.rotation.y
      const hit = pose.hurt ?? 0
      pivot.rotation.set(-.085 * hit, 0, -.056 * hit)
      material.emissive.setRGB(.32 * hit, .084 * hit, .028 * hit)
    },
    dispose() {
      if (disposed) return
      disposed = true
      root.removeFromParent()
      root.clear()
      mesh.skeleton.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
