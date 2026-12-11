// Paints some layers of the facade and roof textures. prepareCity.ts runs a few of these side by
// side, next to the worker that builds the city mesh, so the textures are ready by the time it is.

import { drawTextureLayer, type TextureJob } from './textures'

export interface TextureRequest {
  jobs: TextureJob[]
  scale: number
}

export type TextureReply = { layers: (TextureJob & { data: Uint8Array })[] } | { error: string }

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<TextureRequest>) => void) | null
  postMessage: (message: TextureReply, transfer: Transferable[]) => void
}

ctx.onmessage = ({ data: { jobs, scale } }) => {
  try {
    if (typeof OffscreenCanvas === 'undefined') throw new Error('OffscreenCanvas unavailable')
    const layers = jobs.map((job) => ({ ...job, data: drawTextureLayer(job, scale) }))
    ctx.postMessage({ layers }, layers.map((layer) => layer.data.buffer as ArrayBuffer))
  } catch (error) {
    ctx.postMessage({ error: String(error) }, [])
  }
}
