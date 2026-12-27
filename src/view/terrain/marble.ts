import type { Vec } from '../../sim/types.ts'
import { sampler, tau } from './garden.ts'

// Stone cutting happens only on a cold canvas bake. Interpolate on the
// actual mitered slab so veins end cleanly at joints, even on the bends.
export function veining(random: () => number) {
  const seam = new Path2D(),
    hairline = new Path2D()
  function trace([a, b, c, d]: Vec[]) {
    if (random() < 0.25) return
    const flip = random() < 0.5
    function at(u: number, v: number) {
      if (flip) u = 1 - u
      return {
        x: (a.x + (b.x - a.x) * u) * (1 - v) + (d.x + (c.x - d.x) * u) * v,
        z: (a.z + (b.z - a.z) * u) * (1 - v) + (d.z + (c.z - d.z) * u) * v,
      }
    }
    const start = random() * 0.43 + 0.08
    const span = 0.19 + random() * 0.28
    const bend = at(start + 0.46 * span, 0.51)
    const p = at(start, 0.02),
      q = at(start + span, 0.98)
    const k = at(start + 0.41 * span, 0.29),
      l = at(start + 0.18 * span, 0.41)
    const m = at(start + 0.86 * span, 0.63),
      n = at(start + 0.74 * span, 0.84)
    seam.moveTo(p.x, p.z)
    seam.bezierCurveTo(k.x, k.z, l.x, l.z, bend.x, bend.z)
    seam.bezierCurveTo(m.x, m.z, n.x, n.z, q.x, q.z)
    const end = at(start + 0.05, 0.76 + random() * 0.2)
    const spur = at(start + 0.43 * span, 0.72),
      fork = at(start + 0.08, 0.64)
    hairline.moveTo(bend.x, bend.z)
    hairline.bezierCurveTo(spur.x, spur.z, fork.x, fork.z, end.x, end.z)
  }
  return { trace, seam, hairline }
}

// Small fans of water-worn, half-buried stones. Each fan shares a long
// axis with its bank. Keep all cast edges below the refracted water pass.
export function shingle(c: CanvasRenderingContext2D) {
  const random = sampler(4119)
  const occlusion = new Path2D(),
    shade = new Path2D(),
    lip = new Path2D()
  const faces = [new Path2D(), new Path2D(), new Path2D()]
  function fan(x: number, z: number, angle: number, size: number) {
    const dx = Math.cos(angle),
      dz = Math.sin(angle)
    const count = 4 + Math.floor(random() * 6)
    for (let i = 0; i < count; i++) {
      const u = i ? (random() - 0.5) * size * 6 : 0
      const v = i ? (random() - 0.5) * size * 3 : 0
      const px = x + u * dx - v * dz,
        pz = z + u * dz + v * dx
      const r = size * (i ? 0.18 + random() * 0.42 : 1)
      const h = r * (0.48 + random() * 0.34)
      const a = angle + random() - 0.5
      const face = faces[Math.floor(random() * faces.length)]
      function oval(path: Path2D, off: number, scale: number) {
        path.moveTo(px + off + r * scale * Math.cos(a), pz - off + r * scale * Math.sin(a))
        path.ellipse(px + off, pz - off, r * scale, h * scale, a, 0, tau)
      }
      oval(occlusion, r * 0.25, 1.31)
      oval(shade, r * 0.1, 1.03)
      oval(face, 0, 0.91)
      oval(lip, -r * 0.18, 0.58)
    }
  }
  function finish() {
    const layers = [occlusion, shade, ...faces, lip]
    const colors = ['#14536655', '#1b676fb9', '#74a99c', '#b0c9a5', '#519d96', '#e1f4c74d']
    layers.forEach((path, index) => {
      c.fillStyle = colors[index]
      c.fill(path)
    })
  }
  return { fan, finish }
}
