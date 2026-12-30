export const PACKET_BYTES = 90
export const MAX_PACKETS = 3750
export const SAMPLES_PER_PACKET = 960 // 20 ms on the 48 kHz Opus clock

// RFC 6716 §3.1. The TOC configuration selects SILK, hybrid or CELT.
const silkSamples = [480, 960, 1920, 2880]
function frameSamples(config: number) {
  if (config < 12) return silkSamples[config & 3]
  if (config < 16) return 480 << (config & 1)
  return 120 << (config & 3)
}

export function validOpusPacket(bytes: Uint8Array): boolean {
  if (bytes.length !== PACKET_BYTES || bytes[0] & 4) return false // mono only
  const code = bytes[0] & 3
  const count = code === 0 ? 1 : code === 3 ? bytes[1] & 63 : 2
  if (count * frameSamples(bytes[0] >> 3) !== SAMPLES_PER_PACKET) return false

  let start = 1
  let end = bytes.length
  let vbr = code === 2
  if (code === 3) {
    const flags = bytes[start++]
    vbr = !!(flags & 0x80)
    if (flags & 0x40) end -= bytes[start++]
  }
  // Extended padding (255) and two-byte frame lengths (252+) cannot
  // fit in 90 bytes. Require a nonempty payload for every frame.
  if (!vbr) return end > start && (end - start) % count === 0
  for (let i = 1; i < count; i++) {
    const size = bytes[start++]
    if (!size || size >= end - start) return false
    end -= size
  }
  return end > start
}
