// Projected plates and hit figures grow only at a new high-water mark.
// When trimming an idle pool the old frame is already out of view.
type Column = Float64Array | Int32Array | Int8Array | Uint8Array
export function resizeColumn<T extends Column>(array: T, length: number): T {
  const Type = array.constructor as new (length: number) => T
  const resized = new Type(length)
  if (length >= array.length) resized.set(array)
  return resized
}
