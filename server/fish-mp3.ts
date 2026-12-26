// Indexed by the Layer III bitrate field. Free format has no calculable frame length.
const mpeg1Kbps = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
const mpeg2Kbps = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0]
const sampleRates = [44100, 48000, 32000, 0]

function audioStart(bytes: Buffer): number {
  if (bytes.toString('latin1', 0, 3) !== 'ID3') return 0
  const version = bytes[3]
  const flags = bytes[5]
  if (version < 2 || version > 4 || bytes[4] === 0xff) return -1
  if (flags & (0xff >> version)) return -1 // Reserved low bits in ID3v2.2, v2.3 and v2.4.

  let size = 0
  for (let i = 6; i < 10; i++) {
    if (bytes[i] & 0x80) return -1
    size = size * 128 + bytes[i]
  }
  const end = 10 + size
  if (end > bytes.length) return -1
  if (!(flags & 0x10)) return end

  // The optional v2.4 footer mirrors the header and is excluded from the tag size.
  if (bytes.toString('latin1', end, end + 3) !== '3DI') return -1
  if (!bytes.subarray(end + 3, end + 10).equals(bytes.subarray(3, 10))) return -1
  return end + 10
}

export function validFishMp3(bytes: Buffer): boolean {
  if (bytes.length < 288 || bytes.length > 512 * 1024) return false
  let offset = audioStart(bytes)
  if (offset < 0) return false
  let frames = 0
  let sampleRate = 0
  while (offset < bytes.length) {
    if (offset + 4 > bytes.length || bytes[offset] !== 0xff) return false
    const header = bytes[offset + 1] & 0xfe // Ignore the CRC protection bit.
    if (header !== 0xfa && header !== 0xf2) return false
    const mpeg1 = header === 0xfa
    const format = bytes[offset + 2]
    const kbps = (mpeg1 ? mpeg1Kbps : mpeg2Kbps)[format >> 4]
    const rate = sampleRates[(format >> 2) & 3] / (mpeg1 ? 1 : 2)
    if (!kbps || !rate || (bytes[offset + 3] & 3) === 2) return false
    if (frames && rate !== sampleRate) return false
    sampleRate = rate
    const padding = (format >> 1) & 1
    offset += Math.floor(((mpeg1 ? 144000 : 72000) * kbps) / rate) + padding
    frames++
  }
  // Require a second sync at the predicted boundary and a complete final frame.
  return frames >= 2 && offset === bytes.length
}
