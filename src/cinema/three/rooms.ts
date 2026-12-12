import * as THREE from 'three'
import type { SceneKind } from '../MeetingScene'
import { makePerson, mat, type Person, type Pose } from './people'

// The four meeting rooms in real 3D: a press conference, a town hall meeting, a council dinner
// and the mayor's office. Each returns its scene, the camera's path and an update for the people
// and the lights (camera flashes, candle flicker).

/** One camera angle: where the camera starts and ends (position, target), its lens, or an orbit. */
export interface CameraMove {
  from: [THREE.Vector3, THREE.Vector3]
  to: [THREE.Vector3, THREE.Vector3]
  fov?: number
  orbit?: { center: THREE.Vector3; radius: number; height: [number, number]; angle: [number, number] }
}

export interface Room {
  scene: THREE.Scene
  /** Two angles with a cut between them: a wide establishing shot, then a closer one */
  shots: [CameraMove, CameraMove]
  update: (t: number) => void
  dispose: () => void
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Dobrich at dusk through a window: a warm sky and a skyline with lit windows. */
function duskTexture(seed: number) {
  return canvasTexture(512, 320, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 320)
    sky.addColorStop(0, '#26305c')
    sky.addColorStop(0.45, '#7a4f7a')
    sky.addColorStop(0.78, '#f09a5a')
    sky.addColorStop(1, '#ffcf86')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 320)
    let x = 0
    let n = seed
    const rnd = () => ((n = (n * 9301 + 49297) % 233280) / 233280)
    while (x < 512) {
      const w = 30 + rnd() * 60
      const h = 70 + rnd() * 160
      g.fillStyle = '#111521'
      g.fillRect(x, 320 - h, w, h)
      for (let wy = 320 - h + 8; wy < 312; wy += 14) {
        for (let wx = x + 5; wx < x + w - 6; wx += 11) {
          if (rnd() < 0.42) {
            g.fillStyle = rnd() < 0.8 ? '#ffcf7a' : '#cfe6ff'
            g.fillRect(wx, wy, 5, 7)
          }
        }
      }
      x += w + 2
    }
  })
}

const flagBg = () => canvasTexture(96, 60, (g) => {
  g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 96, 20)
  g.fillStyle = '#00966e'; g.fillRect(0, 20, 96, 20)
  g.fillStyle = '#d62612'; g.fillRect(0, 40, 96, 20)
})
const flagEu = () => canvasTexture(96, 64, (g) => {
  g.fillStyle = '#003399'; g.fillRect(0, 0, 96, 64)
  g.fillStyle = '#ffcc00'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    g.beginPath()
    g.arc(48 + Math.cos(a) * 20, 32 + Math.sin(a) * 20, 2.6, 0, Math.PI * 2)
    g.fill()
  }
})

function box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, extra?: THREE.MeshStandardMaterialParameters) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, extra))
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

/** The shell of a room: floor, back and side walls, ceiling, windows onto the city. */
function shell(scene: THREE.Scene, opts: { wall: number; floor: number; windows: [number, number][]; width?: number }) {
  const width = opts.width ?? 16
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, 18), mat(opts.floor, { roughness: 0.55 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const back = new THREE.Mesh(new THREE.PlaneGeometry(width, 6), mat(opts.wall))
  back.position.set(0, 3, -5)
  back.receiveShadow = true
  scene.add(back)
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(18, 6), mat(opts.wall))
    wall.position.set((side * width) / 2, 3, 2)
    wall.rotation.y = -side * Math.PI / 2
    wall.receiveShadow = true
    scene.add(wall)
  }
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, 18), mat(0x1a1612))
  ceiling.position.set(0, 5.2, 2)
  ceiling.rotation.x = Math.PI / 2
  scene.add(ceiling)
  const textures: THREE.Texture[] = []
  opts.windows.forEach(([x, w], i) => {
    const texture = duskTexture(17 + i * 31)
    textures.push(texture)
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.4), new THREE.MeshBasicMaterial({ map: texture }))
    pane.position.set(x, 2.7, -4.98)
    scene.add(pane)
    scene.add(box(w + 0.2, 0.14, 0.2, 0x2a1d14, x, 1.45, -4.9))
    scene.add(box(w + 0.2, 0.14, 0.2, 0x2a1d14, x, 3.95, -4.9))
    scene.add(box(0.1, 2.5, 0.16, 0x2a1d14, x, 2.7, -4.92))
    // Evening light pours in through the window, visible as a beam in the dusty air
    const light = new THREE.SpotLight(0xff9a50, 14, 14, 0.55, 0.7, 1.4)
    light.position.set(x, 3, -6)
    light.target.position.set(x * 0.4, 0, 1)
    scene.add(light, light.target)
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 7), beamMaterial())
    beam.position.set(x * 0.75, 1.6, -2.2)
    beam.rotation.x = -1.05
    beam.rotation.y = -x * 0.03
    scene.add(beam)
  })
  return textures
}

let beamTexture: THREE.Texture | null = null
/** A soft additive beam of light (drawn once, shared). */
function beamMaterial() {
  beamTexture ??= canvasTexture(64, 256, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 256)
    grad.addColorStop(0, 'rgba(255,190,120,0.55)')
    grad.addColorStop(1, 'rgba(255,190,120,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 256)
    const side = g.createLinearGradient(0, 0, 64, 0)
    side.addColorStop(0, 'rgba(0,0,0,1)')
    side.addColorStop(0.25, 'rgba(0,0,0,0)')
    side.addColorStop(0.75, 'rgba(0,0,0,0)')
    side.addColorStop(1, 'rgba(0,0,0,1)')
    g.globalCompositeOperation = 'destination-out'
    g.fillStyle = side
    g.fillRect(0, 0, 64, 256)
  })
  return new THREE.MeshBasicMaterial({ map: beamTexture, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
}

/** Dust floating in the light: a few hundred points drifting slowly. */
function dust(scene: THREE.Scene) {
  const count = 260
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 12
    positions[i * 3 + 1] = Math.random() * 4.5
    positions[i * 3 + 2] = -4.5 + Math.random() * 9
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffe0b0, size: 0.025, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }))
  scene.add(points)
  return (t: number) => {
    points.position.y = Math.sin(t * 0.2) * 0.15
    points.rotation.y = t * 0.01
  }
}

function flags(scene: THREE.Scene, x: number, z: number) {
  const textures = [flagBg(), flagEu()]
  textures.forEach((texture, i) => {
    const px = x + (i ? 0.8 : -0.8)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.8, 8), mat(0xc9a64a, { metalness: 0.7, roughness: 0.3 }))
    pole.position.set(px, 1.4, z)
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6, 8, 4), new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.9 }))
    cloth.position.set(px + 0.46, 2.35, z)
    cloth.name = 'flag'
    scene.add(pole, cloth)
  })
  return textures
}

function lights(scene: THREE.Scene, key: THREE.Vector3, target: THREE.Vector3, shadows: boolean) {
  scene.add(new THREE.HemisphereLight(0x8aa0c8, 0x2a1a10, 0.55))
  scene.add(new THREE.AmbientLight(0xffe4c0, 0.25))
  const spot = new THREE.SpotLight(0xffe2b8, 60, 24, 0.6, 0.45, 1.3)
  spot.position.copy(key)
  spot.target.position.copy(target)
  spot.castShadow = shadows
  spot.shadow.mapSize.set(1024, 1024)
  spot.shadow.bias = -0.0004
  scene.add(spot, spot.target)
}

function placePeople(scene: THREE.Scene, list: { x: number; z: number; rot: number; pose: Pose; seated?: boolean; scale?: number }[], seed: number) {
  const people: Person[] = list.map((p, i) => {
    const person = makePerson(seed + i * 7, p.pose, { seated: p.seated })
    person.root.position.set(p.x, 0, p.z)
    person.root.rotation.y = p.rot
    if (p.scale) person.root.scale.multiplyScalar(p.scale)
    scene.add(person.root)
    return person
  })
  return people
}

function animateFlags(scene: THREE.Scene, t: number) {
  scene.traverse((o) => {
    if (o.name !== 'flag') return
    const g = (o as THREE.Mesh).geometry as THREE.PlaneGeometry
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      pos.setZ(i, Math.sin(x * 6 + t * 3) * 0.05 * (x + 0.45))
    }
    pos.needsUpdate = true
  })
}

export function buildRoom(kind: SceneKind, shadows: boolean): Room {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0a0809)
  scene.fog = new THREE.Fog(0x0a0809, 10, 24)
  const textures: THREE.Texture[] = []
  let people: Person[] = []
  const extra: ((t: number) => void)[] = [dust(scene)]
  let shots: Room['shots']

  if (kind === 'press') {
    textures.push(...shell(scene, { wall: 0x3b2a20, floor: 0x2a1d16, windows: [[-5, 3], [5, 3]] }))
    textures.push(...flags(scene, -2.6, -4.2))
    scene.add(box(4.2, 0.5, 0.06, 0x8c2a22, 0, 3.6, -4.95))
    const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.06, 10, 40), mat(0xd9b26a, { metalness: 0.8, roughness: 0.3, emissive: 0x3a2a10 }))
    emblem.position.set(0, 4.6, -4.9)
    scene.add(emblem)
    scene.add(box(1.3, 1.15, 0.7, 0x5a3b26, 0, 0.58, -1.6))
    for (let i = 0; i < 4; i++) {
      const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), mat(0x111111))
      mic.position.set(-0.3 + i * 0.2, 1.35, -1.35)
      mic.rotation.x = -0.4
      mic.rotation.z = (i - 1.5) * 0.15
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), mat(0x1e1e22))
      head.position.set(0, 0.27, 0)
      mic.add(head)
      scene.add(mic)
    }
    people = placePeople(scene, [
      { x: 0, z: -2.3, rot: 0, pose: 'gesture' },
      ...[-2.4, -1.2, 0, 1.2, 2.4].map((x, i) => ({ x, z: 1.1, rot: Math.PI, pose: (i % 2 ? 'phone' : 'idle') as Pose })),
      ...[-3, -1.8, -0.6, 0.6, 1.8, 3].map((x, i) => ({ x: x + 0.2, z: 2.4, rot: Math.PI, pose: (i % 3 === 0 ? 'phone' : 'idle') as Pose })),
    ], 11)
    lights(scene, v(0, 4.6, 1.8), v(0, 1.3, -2), shadows)
    // Camera flashes from the reporters
    const flashes = [-2, 0.5, 2.6].map((x) => {
      const light = new THREE.PointLight(0xffffff, 0, 9, 2)
      light.position.set(x, 2, 1.2)
      scene.add(light)
      return light
    })
    extra.push((t) => flashes.forEach((f, i) => { f.intensity = Math.sin(t * 7.3 + i * 2.1) > 0.985 ? 40 : f.intensity * 0.6 }))
    shots = [
      { from: [v(0.2, 2.5, 8), v(0, 1.6, -2)], to: [v(0.5, 2.0, 4.5), v(0, 1.55, -2.2)], fov: 40 },
      // Over a reporter's shoulder onto the mayor, a long lens
      { from: [v(1.4, 1.75, 2.6), v(0, 1.62, -2.3)], to: [v(0.9, 1.7, 1.9), v(0, 1.62, -2.3)], fov: 24 },
    ]
  } else if (kind === 'hall') {
    textures.push(...shell(scene, { wall: 0x2d2f3a, floor: 0x1e1915, windows: [[-6, 2.4], [6, 2.4]], width: 18 }))
    textures.push(...flags(scene, 2.4, -4.4))
    scene.add(box(8, 0.45, 2.2, 0x4a3324, 0, 0.22, -3.8))
    scene.add(box(0.7, 1.2, 0.5, 0x5a3e2a, 0, 1.05, -3.3))
    const rows: { x: number; z: number; rot: number; pose: Pose; seated: boolean }[] = []
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 7; i++) {
        rows.push({ x: -4.2 + i * 1.4 + (row % 2) * 0.35, z: -0.6 + row * 1.5, rot: Math.PI, pose: (i + row) % 3 === 0 ? 'hand' : 'idle', seated: true })
        scene.add(box(0.55, 0.06, 0.5, 0x3a2418, -4.2 + i * 1.4 + (row % 2) * 0.35, 0.45, -0.6 + row * 1.5))
      }
    }
    people = placePeople(scene, [{ x: 0, z: -3.9, rot: 0, pose: 'gesture' }, ...rows], 23)
    people[0].root.position.y = 0.45
    for (const x of [-4, 0, 4]) {
      const lamp = new THREE.PointLight(0xffd9a0, 6, 10, 2)
      lamp.position.set(x, 4.6, 0)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }))
      bulb.position.copy(lamp.position)
      scene.add(lamp, bulb)
    }
    lights(scene, v(0, 4.8, -0.5), v(0, 1.4, -3.8), shadows)
    shots = [
      { from: [v(-5.5, 2.8, 7), v(0, 1.4, -3.5)], to: [v(-1.5, 2.3, 5.5), v(0, 1.4, -3.6)], fov: 42 },
      // Down the aisle among the raised hands
      { from: [v(2.6, 1.3, 2.2), v(0, 1.7, -3.9)], to: [v(1.4, 1.35, 0.6), v(0, 1.75, -3.9)], fov: 30 },
    ]
  } else if (kind === 'dinner') {
    textures.push(...shell(scene, { wall: 0x3a2418, floor: 0x2b1b12, windows: [[0, 4]] }))
    scene.add(box(1.8, 0.08, 7, 0xf1ece2, 0, 0.78, -1.5))
    scene.add(box(1.6, 0.7, 6.8, 0x3a2418, 0, 0.38, -1.5))
    const candles: THREE.PointLight[] = []
    for (const z of [-4, -2.5, -1, 0.5]) {
      scene.add(box(0.05, 0.3, 0.05, 0xf4ead0, 0, 0.97, z))
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc060 }))
      flame.position.set(0, 1.15, z)
      const light = new THREE.PointLight(0xffa040, 3, 4, 2)
      light.position.set(0, 1.2, z)
      candles.push(light)
      scene.add(flame, light)
      for (const side of [-0.55, 0.55]) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 18), mat(0xffffff))
        plate.position.set(side, 0.83, z + 0.4)
        scene.add(plate)
      }
    }
    extra.push((t) => candles.forEach((c, i) => { c.intensity = 2.6 + Math.sin(t * 13 + i * 3) * 0.5 + Math.sin(t * 29 + i) * 0.3 }))
    const seats: { x: number; z: number; rot: number; pose: Pose; seated: boolean }[] = []
    ;[-4, -2.5, -1, 0.5].forEach((z, i) => {
      seats.push({ x: -1.15, z: z + 0.4, rot: Math.PI / 2, pose: i % 2 ? 'glass' : 'idle', seated: true })
      seats.push({ x: 1.15, z: z + 0.4, rot: -Math.PI / 2, pose: i % 2 ? 'idle' : 'glass', seated: true })
    })
    people = placePeople(scene, [...seats, { x: 0, z: -5.3 + 0.6, rot: 0, pose: 'glass', seated: true }], 41)
    const chandelier = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 8, 40), mat(0xd9b26a, { metalness: 0.8, roughness: 0.3, emissive: 0x553311 }))
    chandelier.rotation.x = Math.PI / 2
    chandelier.position.set(0, 3.4, -1.5)
    const glow = new THREE.PointLight(0xffd090, 12, 10, 2)
    glow.position.set(0, 3.2, -1.5)
    scene.add(chandelier, glow)
    lights(scene, v(2.5, 4.5, 2.5), v(0, 0.9, -1.5), shadows)
    shots = [
      { from: [v(0, 0, 0), v(0, 0, 0)], to: [v(0, 0, 0), v(0, 0, 0)], orbit: { center: v(0, 1.1, -1.6), radius: 5.6, height: [2.9, 2.2], angle: [-1.05, -0.2] }, fov: 40 },
      // Low along the table, the glasses raised
      { from: [v(0.35, 1.05, 2.2), v(0, 1.2, -3.5)], to: [v(0.25, 1.0, 1.4), v(0, 1.25, -3.6)], fov: 30 },
    ]
  } else {
    textures.push(...shell(scene, { wall: 0x30261f, floor: 0x2a1c12, windows: [[0, 6.5]] }))
    textures.push(...flags(scene, -3.6, -4.3))
    scene.add(box(2.6, 0.1, 1.2, 0x5a3b25, 0, 0.82, -1.6))
    scene.add(box(2.5, 0.78, 1.1, 0x3a2616, 0, 0.39, -1.6))
    scene.add(box(0.5, 0.03, 0.35, 0xf1ece2, -0.4, 0.88, -1.35))
    scene.add(box(0.45, 0.03, 0.32, 0xe2dccf, -0.35, 0.9, -1.33))
    const lamp = new THREE.PointLight(0xffd090, 8, 6, 2)
    lamp.position.set(0.9, 1.4, -1.5)
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 14, 1, true), mat(0x2f6b45, { emissive: 0x112211, side: THREE.DoubleSide }))
    shade.position.set(0.9, 1.35, -1.6)
    scene.add(lamp, shade)
    for (let i = 0; i < 4; i++) scene.add(box(1.4, 0.05, 0.4, 0x4a3020, 5.6, 0.6 + i * 0.6, -4.6))
    people = placePeople(scene, [{ x: 0, z: -2.4, rot: 0, pose: 'write', seated: true }], 61)
    lights(scene, v(-2, 4.2, 2), v(0, 1, -1.8), shadows)
    shots = [
      { from: [v(0, 1.7, 7), v(0, 1.3, -1.6)], to: [v(0.3, 1.6, 3.5), v(0, 1.25, -1.8)], fov: 40 },
      // Close on the pen and the papers, the city behind
      { from: [v(-1.1, 1.35, -0.3), v(-0.35, 0.95, -1.35)], to: [v(-0.85, 1.25, -0.55), v(-0.35, 0.92, -1.35)], fov: 32 },
    ]
  }

  return {
    scene,
    shots: shots!,
    update: (t) => {
      for (const p of people) p.update(t)
      for (const f of extra) f(t)
      animateFlags(scene, t)
    },
    dispose: () => {
      textures.forEach((t) => t.dispose())
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        // Shared geometry and materials stay; per-scene ones are freed.
        if (mesh.isMesh && mesh.geometry && !mesh.geometry.userData.shared) mesh.geometry.dispose()
      })
    },
  }
}
