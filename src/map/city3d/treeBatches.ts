import { boxInFrustum } from './visibility'

/** Repack only when the visible trees or their mesh detail change. */
export class VisibleTreeBatches {
  readonly counts: [number, number, number] = [0, 0, 0]
  readonly data: Float32Array
  private readonly groups: Int8Array
  private readonly trees: Float32Array
  private readonly chunks: Float32Array
  private readonly conifersFrom: number

  constructor(trees: Float32Array, chunks: Float32Array, conifersFrom: number) {
    this.trees = trees
    this.chunks = chunks
    this.conifersFrom = conifersFrom
    this.data = new Float32Array(trees.length)
    this.groups = new Int8Array(chunks.length / 7).fill(-1)
  }

  update(planes: Float64Array, [cx, cy, cz]: number[]) {
    const near = 380 + Math.max(0, cz - 250) * 0.4
    let changed = false
    const chunks = this.chunks
    const counts: [number, number, number] = [0, 0, 0]
    for (let i = 0; i < chunks.length; i += 7) {
      const start = chunks[i], count = chunks[i + 1]
      const minX = chunks[i + 2], minY = chunks[i + 3], maxX = chunks[i + 4], maxY = chunks[i + 5], maxH = chunks[i + 6]
      const dx = Math.max(minX - cx, 0, cx - maxX)
      const dy = Math.max(minY - cy, 0, cy - maxY)
      const dz = Math.max(0, cz - maxH)
      const distance2 = dx * dx + dy * dy + dz * dz
      let group = -1
      if (distance2 <= 3200 ** 2 && boxInFrustum(planes, minX, minY, 0, maxX, maxY, maxH)) {
        group = start >= this.conifersFrom ? 2 : distance2 < near * near ? 0 : 1
        counts[group] += count
      }
      if (this.groups[i / 7] !== group) {
        changed = true
        this.groups[i / 7] = group
      }
    }

    if (!changed) return false
    const offsets = [0, counts[0] * 4, (counts[0] + counts[1]) * 4]
    for (let i = 0; i < chunks.length; i += 7) {
      const group = this.groups[i / 7]
      if (group < 0) continue
      const start = chunks[i] * 4
      const count = chunks[i + 1] * 4
      this.data.set(this.trees.subarray(start, start + count), offsets[group])
      offsets[group] += count
    }
    this.counts[0] = counts[0]
    this.counts[1] = counts[1]
    this.counts[2] = counts[2]
    return true
  }
}
