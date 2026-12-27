import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

// Keep the chosen full-resolution painting outside Vite's public directory.
// Sample each PNG directly from the painting. Let CSS and launchers round it.
const source = fileURLToPath(new URL('./pondweight-punch.png', import.meta.url))
const dest = (name) => fileURLToPath(new URL('../public/' + name + '.png', import.meta.url))
const png = { compressionLevel: 9, adaptiveFiltering: true }
const resize = (size) =>
  sharp(source).removeAlpha().resize(size, size, { kernel: sharp.kernel.lanczos3, fit: 'cover' })

for (const size of [192, 512])
  await resize(size)
    .png(png)
    .toFile(dest('app-' + size))

// The fist is low and left of the eyes. Centre the mask on (445, 568) in
// the painting so both fit within the 204.8 px safe radius on a 512 px icon.
const size = 400
const left = 82
const top = 34
const art = await resize(size)
  .extend({
    left,
    top,
    right: 512 - size - left,
    bottom: 512 - size - top,
    extendWith: 'copy',
  })
  .raw()
  .toBuffer()
const raw = { width: 512, height: 512, channels: 3 }
const bleed = Buffer.alloc(art.length)

// Ease from the untouched centre into progressively softer samples of the
// same sky. A broad falloff hides the rectangular image edge on round masks.
const blur = (radius) => sharp(art, { raw }).blur(radius).raw().toBuffer()
const near = await blur(3)
const far = await blur(24)
const sky = [2, 72, 87]
const falloff = 80
const inset = size / 2 - falloff
const smooth = (x) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}
for (let y = 0; y < 512; y++) {
  for (let x = 0; x < 512; x++) {
    const dx = Math.abs(x + 0.5 - left - size / 2)
    const dy = Math.abs(y + 0.5 - top - size / 2)
    const d = Math.hypot(Math.max(0, dx - inset), Math.max(0, dy - inset)) - falloff
    const a = smooth((d + 12) / 14)
    const b = smooth((d + 9) / 35)
    const tint = smooth((d + 2) / 94)
    for (let c = 0; c < 3; c++) {
      const i = (y * 512 + x) * 3 + c
      const color = art[i] * (1 - a) + near[i] * a
      bleed[i] = Math.round((color * (1 - b) + far[i] * b) * (1 - tint) + sky[c] * tint)
    }
  }
}
await sharp(bleed, { raw }).png(png).toFile(dest('maskable-512'))
