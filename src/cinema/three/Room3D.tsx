import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { SceneKind } from '../MeetingScene'
import '../meeting.css'
import { buildRoom, type CameraMove } from './rooms'

// A meeting room in real 3D, filmed in two shots with a cut: a wide establishing move, then a
// closer angle on a longer lens. Bloom makes lamps, windows and flashes glow. It opens with a
// light leak (the exposure falls from white) and ends by fading the exposure to black.

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const EXPOSURE = 1.15
const IN_MS = 900
const OUT_MS = 800

export default function Room3D({ kind, phase, duration }: { kind: SceneKind; phase: 'in' | 'hold' | 'out'; duration: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const phaseRef = useRef(phase)
  const phaseAt = useRef(performance.now())
  if (phaseRef.current !== phase) {
    phaseRef.current = phase
    phaseAt.current = performance.now()
  }

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const low = document.documentElement.dataset.graphics === 'low'
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance' })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 0.85 : 1.25))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 4
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = !low
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const room = buildRoom(kind, !low)
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60)
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(room.scene, camera))
    // Glow from the windows, lamps, candles and camera flashes (computed at half size)
    const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.78)
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
    const resize = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      renderer.setSize(w, h, false)
      composer.setSize(w, h)
      bloom.resolution.set(Math.round(w / 2), Math.round(h / 2))
      camera.aspect = w / Math.max(1, h)
      camera.updateProjectionMatrix()
    }
    resize()
    window.addEventListener('resize', resize)

    const start = performance.now()
    const position = new THREE.Vector3()
    const target = new THREE.Vector3()
    const place = (move: CameraMove, k: number) => {
      if (move.orbit) {
        const o = move.orbit
        const a = o.angle[0] + (o.angle[1] - o.angle[0]) * k
        position.set(o.center.x + Math.sin(a) * o.radius, o.height[0] + (o.height[1] - o.height[0]) * k, o.center.z + Math.cos(a) * o.radius)
        target.copy(o.center)
      } else {
        position.lerpVectors(move.from[0], move.to[0], k)
        target.lerpVectors(move.from[1], move.to[1], k)
      }
      if (move.fov && camera.fov !== move.fov) {
        camera.fov = move.fov
        camera.updateProjectionMatrix()
      }
    }
    let frame = 0
    const loop = (now: number) => {
      const elapsed = (now - start) / 1000
      const progress = Math.min(1, (now - start) / duration)
      // The cut: the wide shot takes the first 55 %, the close one the rest
      const [wide, close] = room.shots
      if (progress < 0.55) place(wide, ease(progress / 0.55))
      else place(close, ease((progress - 0.55) / 0.45))
      // A little handheld breath in the camera
      position.x += Math.sin(elapsed * 0.9) * 0.01
      position.y += Math.sin(elapsed * 1.3) * 0.012
      camera.position.copy(position)
      camera.lookAt(target)
      // Exposure: in from a light leak, out to black
      const since = now - phaseAt.current
      if (phaseRef.current === 'in') renderer.toneMappingExposure = EXPOSURE + (4 - EXPOSURE) * (1 - ease(Math.min(1, since / IN_MS)))
      else if (phaseRef.current === 'out') renderer.toneMappingExposure = EXPOSURE * (1 - ease(Math.min(1, since / OUT_MS)))
      else renderer.toneMappingExposure = EXPOSURE
      room.update(elapsed)
      composer.render()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      room.dispose()
      composer.dispose()
      renderer.dispose()
    }
  }, [kind, duration])

  return (
    <div className={`mt-scene mt-3d mt-phase-${phase}`} aria-hidden>
      <div className="mt-stagebox"><canvas ref={canvas} className="mt-canvas" /></div>
      <div className="mt-grade" />
      <div className="mt-leak" />
    </div>
  )
}
