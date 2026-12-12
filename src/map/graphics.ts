import { useSyncExternalStore } from 'react'

// Graphics preset, chosen in Settings. High (the default) draws the map at full quality.
// Low is for weak graphics chips: at 1080p on an Intel UHD chip it makes camera moves ~45% faster.
//  · the map canvas is drawn at 0.8× the screen resolution and scaled up by the browser;
//  · the 256 px satellite photos are treated as 320 px, so a zoomed-out, tilted view loads the next
//    zoom down (~55 photos instead of ~185); from zoom 17.3 in the sharpest photos are still used;
//  · street names along a line, re-laid out on the CPU every frame in a tilted view, repeat less often.
// Max is for strong graphics cards, and costs more GPU time and memory than High:
//  · the map is drawn at 1.5× the screen resolution (at least 2×, at most 3×) and scaled down, which
//    smooths the edges of the 3D buildings and the shimmer of their windows;
//  · building textures are painted at twice the resolution (1024 px), with 16× anisotropic filtering;
//  · satellite photos are treated as 192 px, so the sharper zoom level loads a little sooner;
//  · the lit ground relief goes one octave finer.
// On every preset, dynamic resolution (frameGovernor.ts) lowers the canvas resolution step by step
// while the map runs under ~45 frames a second, and raises it again once there is room.

export type GraphicsPreset = 'max' | 'high' | 'low'

const KEY = 'dobrich.graphics'
const listeners = new Set<() => void>()
let preset = readPreset()

function readPreset(): GraphicsPreset {
  try {
    const stored = localStorage.getItem(KEY)
    return stored === 'low' || stored === 'max' ? stored : 'high'
  } catch {
    return 'high'
  }
}

function setPreset(next: GraphicsPreset) {
  if (preset === next) return
  preset = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // Keep the setting for this visit if storage is unavailable.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeGraphics(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useGraphicsPreset(): [GraphicsPreset, (preset: GraphicsPreset) => void] {
  return [useSyncExternalStore(subscribeGraphics, () => preset, () => 'high'), setPreset]
}

export interface GraphicsSettings {
  /** Pixel ratio of the map canvas */
  pixelRatio: number
  /** Tile size the satellite photos are declared with */
  satelliteTileSize: number
  /** Distance between repeats of a street name, in pixels */
  streetNameSpacing: number
  /** Resolution of the building textures: 1 = 512 px, 2 = 1024 px */
  textureScale: number
  /** Most anisotropic filtering samples for the building textures */
  anisotropy: number
  /** How fine the lit ground relief goes (groundDetail.ts) */
  groundQuality: 'low' | 'high' | 'max'
  /**
   * The lowest pixel ratio dynamic resolution (frameGovernor.ts) may drop the map to, when the
   * graphics chip cannot keep ~45 frames a second at `pixelRatio`.
   */
  minPixelRatio: number
}

export function graphicsSettings(of: GraphicsPreset = preset): GraphicsSettings {
  const screen = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  if (of === 'low') {
    const pixelRatio = Math.min(screen, 1) * 0.8
    return { pixelRatio, satelliteTileSize: 320, streetNameSpacing: 420, textureScale: 1, anisotropy: 8, groundQuality: 'low', minPixelRatio: Math.min(pixelRatio, 0.55) }
  }
  if (of === 'max') {
    const pixelRatio = Math.min(3, Math.max(2, screen * 1.5))
    return { pixelRatio, satelliteTileSize: 192, streetNameSpacing: 250, textureScale: 2, anisotropy: 16, groundQuality: 'max', minPixelRatio: Math.min(pixelRatio, Math.max(0.75, screen * 0.75)) }
  }
  return { pixelRatio: screen, satelliteTileSize: 256, streetNameSpacing: 250, textureScale: 1, anisotropy: 8, groundQuality: 'high', minPixelRatio: Math.min(screen, Math.max(0.6, screen * 0.6)) }
}
