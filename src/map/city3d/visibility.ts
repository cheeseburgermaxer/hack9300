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
