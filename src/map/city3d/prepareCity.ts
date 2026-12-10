import type { MeshData } from './city.worker'
import type { TextureImages } from './textures'

const DATA_FILE = `${import.meta.env.BASE_URL}data/city3d.json`
const PREPARATION_TIMEOUT = 15_000

interface PreparedCity {
  mesh: MeshData
  images?: TextureImages
}

export interface CityPreparation {
  ready: Promise<PreparedCity | null>
  cancel: () => void
}

function prepareCity(): CityPreparation {
  let cancel = () => {}
  const ready = new Promise<PreparedCity | null>((resolve, reject) => {
    const worker = new Worker(new URL('./city.worker.ts', import.meta.url), { type: 'module' })
    cancel = () => {
      worker.terminate()
      resolve(null)
    }
    worker.onerror = (error) => {
      worker.terminate()
      reject(error)
    }
    worker.onmessage = ({ data }: MessageEvent<PreparedCity | { error: string }>) => {
      worker.terminate()
      if ('mesh' in data) resolve(data)
      else reject(new Error(data.error))
    }
    worker.postMessage({ url: new URL(DATA_FILE, location.href).href })
  })
  return { ready, cancel: () => cancel() }
}

let warm: { preparation: CityPreparation; timeout: ReturnType<typeof setTimeout> } | undefined

/** Overlap the worker with the map's module download and launch animation. */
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
  return preparation
}
