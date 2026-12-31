import { createHash } from 'node:crypto'

export const maxClipBytes = 512 * 1024 // Both speech providers reject larger responses.

export function clipFilename(key: string) {
  const extension = key.startsWith('opus:') ? '.opus' : '.mp3'
  return createHash('sha256').update(key).digest('hex') + extension
}

export interface ClipStorage {
  has(key: string): Promise<boolean>
  snapshot(key: string, valid: (bytes: Buffer) => boolean): Promise<Buffer | undefined>
  read(key: string, valid: (bytes: Buffer) => boolean): Promise<Buffer | undefined>
  touch(key: string): void
  write(key: string, bytes: Buffer): Promise<void>
}
