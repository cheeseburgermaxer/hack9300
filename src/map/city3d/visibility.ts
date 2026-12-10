/** Extract the six clip planes from a column-major local-to-clip matrix. */
export function clipPlanes(matrix: ArrayLike<number>, planes = new Float64Array(24)) {
  for (let axis = 0; axis < 3; axis++) {
    for (let column = 0; column < 4; column++) {
      const start = column * 4
      planes[axis * 8 + column] = matrix[start + 3] + matrix[start + axis]
      planes[axis * 8 + 4 + column] = matrix[start + 3] - matrix[start + axis]
    }
  }
  return planes
}

/** Reject an entire box only when the corner nearest a plane still falls outside it. */
export function boxInFrustum(planes: Float64Array, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number) {
  for (let i = 0; i < planes.length; i += 4) {
    const a = planes[i], b = planes[i + 1], c = planes[i + 2], d = planes[i + 3]
    if (a * (a < 0 ? minX : maxX) + b * (b < 0 ? minY : maxY) + c * (c < 0 ? minZ : maxZ) + d < 0) return false
  }
  return true
}
import type { BuildingChunk } from './city.worker'


/** Merge only adjacent ranges to keep both draw order and the exact submitted indices. */
export function collectDrawRanges(chunks: Pick<BuildingChunk, 'wallStart' | 'wallEnd' | 'roofStart' | 'roofEnd'>[], part: 'wall' | 'roof', counts: Int32Array, offsets: Int32Array) {
  const startField = part === 'wall' ? 'wallStart' : 'roofStart'
  const endField = part === 'wall' ? 'wallEnd' : 'roofEnd'
  let length = 0
  let end = -1
  for (const chunk of chunks) {
    const start = chunk[startField], nextEnd = chunk[endField]
    if (start === nextEnd) continue
    if (start === end) counts[length - 1] += nextEnd - start
    else {
      counts[length] = nextEnd - start
      offsets[length++] = start * Uint32Array.BYTES_PER_ELEMENT
    }
    end = nextEnd
  }
  return length
}

/** Check a forward ray against a box, with one precomputed reciprocal per axis. */
export function rayIntersectsBox(origin: number[], direction: number[], minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, end: number) {
  let start = 0
  for (let axis = 0; axis < 3; axis++) {
    const low = axis === 0 ? minX : axis === 1 ? minY : minZ
    const high = axis === 0 ? maxX : axis === 1 ? maxY : maxZ
    const coordinate = origin[axis], reciprocal = direction[axis]
    if (!Number.isFinite(reciprocal)) {
      if (coordinate < low || coordinate > high) return false
      continue
    }
    const a = (low - coordinate) * reciprocal, b = (high - coordinate) * reciprocal
    start = Math.max(start, Math.min(a, b))
    end = Math.min(end, Math.max(a, b))
    if (start > end) return false
  }
  return true
}
