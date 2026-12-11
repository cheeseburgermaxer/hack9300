import { graphicsSettings } from '../graphics'
import type { MeshData } from './city.worker'
import type { TextureReply, TextureRequest } from './texture.worker'
import { textureJobs, textureSizes, type TextureImages, type TextureJob } from './textures'
import { FACADE_COUNT, ROOF_COUNT } from './styles'

const DATA_FILE = `${import.meta.env.BASE_URL}data/city3d.json`
const PREPARATION_TIMEOUT = 15_000

interface PreparedCity {
  mesh: MeshData
  /** Missing if the workers could not paint them: CityLayer then paints them itself. */
  images?: TextureImages
  textureScale: number
}

export interface CityPreparation {
  ready: Promise<PreparedCity | null>
  cancel: () => void
  textureScale: number
}

function buildMesh(workers: Worker[]): Promise<MeshData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./city.worker.ts', import.meta.url), { type: 'module' })
    workers.push(worker)
    worker.onerror = (error) => {
      worker.terminate()
      reject(error)
    }
    worker.onmessage = ({ data }: MessageEvent<{ mesh: MeshData } | { error: string }>) => {
      worker.terminate()
      if ('mesh' in data) resolve(data.mesh)
      else reject(new Error(data.error))
    }
    worker.postMessage({ url: new URL(DATA_FILE, location.href).href })
  })
}

/**
 * Paints the texture layers on a few workers at once, next to the mesh worker.
 * Resolves undefined if any of them fails (for example without OffscreenCanvas).
 */
function paintTextures(workers: Worker[], scale: number): Promise<TextureImages | undefined> {
  // Leave a core for the page and one for the mesh worker.
  const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))
  // Biggest layers first, each to the least busy worker.
  const shares = Array.from({ length: count }, () => ({ cost: 0, jobs: [] as TextureJob[] }))
  for (const { cost, ...job } of textureJobs().sort((a, b) => b.cost - a.cost)) {
    const share = shares.reduce((least, s) => (s.cost < least.cost ? s : least))
    share.cost += cost
    share.jobs.push(job)
  }
  const images: TextureImages = {
    ...textureSizes(scale),
    facades: new Array<Uint8Array>(FACADE_COUNT),
    roofs: new Array<Uint8Array>(ROOF_COUNT),
  }
  const parts = shares.map(
    ({ jobs }) =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL('./texture.worker.ts', import.meta.url), { type: 'module' })
        workers.push(worker)
        worker.onerror = (error) => {
          worker.terminate()
          reject(error)
        }
        worker.onmessage = ({ data }: MessageEvent<TextureReply>) => {
          worker.terminate()
          if ('error' in data) return reject(new Error(data.error))
          for (const { kind, index, data: layer } of data.layers) (kind === 'facade' ? images.facades : images.roofs)[index] = layer
          resolve()
        }
        worker.postMessage({ jobs, scale } satisfies TextureRequest)
      }),
  )
  return Promise.all(parts).then(
    () => images,
    (error) => {
      if (import.meta.env.DEV) console.warn('Texture workers failed; painting on the main thread.', error)
      return undefined
    },
  )
}

function prepareCity(): CityPreparation {
  const textureScale = graphicsSettings().textureScale
  const workers: Worker[] = []
  let cancel = () => {}
  const ready = new Promise<PreparedCity | null>((resolve, reject) => {
    cancel = () => {
      workers.forEach((worker) => worker.terminate())
      resolve(null)
    }
    Promise.all([buildMesh(workers), paintTextures(workers, textureScale)]).then(
      ([mesh, images]) => resolve({ mesh, images, textureScale }),
      (error) => {
        workers.forEach((worker) => worker.terminate())
        reject(error)
      },
    )
  })
  return { ready, cancel: () => cancel(), textureScale }
}

let warm: { preparation: CityPreparation; timeout: ReturnType<typeof setTimeout> } | undefined

/** Overlap the workers with the map's module download and launch animation. */
export function warmCityPreparation() {
  if (warm) return
  const preparation = prepareCity()
  const clearWarm = () => {
    if (warm?.preparation !== preparation) return
    clearTimeout(warm.timeout)
    warm = undefined
    preparation.cancel()
  }
  warm = { preparation, timeout: setTimeout(clearWarm, PREPARATION_TIMEOUT) }
  void preparation.ready.catch(clearWarm)
}

export function takeCityPreparation() {
  if (!warm) return prepareCity()
  const { preparation, timeout } = warm
  clearTimeout(timeout)
  warm = undefined
  // The graphics preset changed since warming up: paint the textures again at the new size.
  if (preparation.textureScale !== graphicsSettings().textureScale) {
    preparation.cancel()
    return prepareCity()
  }
  return preparation
}
