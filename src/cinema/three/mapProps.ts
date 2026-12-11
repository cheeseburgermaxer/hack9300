import * as THREE from 'three'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import { makePerson, makeSign, mat, type Person, type Pose } from './people'

// Film props drawn in 3D on the real map, in the real street: a protesting crowd, a construction
// site with a crane, fireworks, snow, rain with lightning, falling coins, reporters with flashes.
// One custom layer shares the map's depth, so the city's buildings hide what stands behind them.

export type PropKind = 'protest' | 'construction' | 'done' | 'fireworks' | 'snow' | 'lightning' | 'money' | 'flashes'

interface Built {
  group: THREE.Group
  update: (t: number, dt: number) => void
  lights?: THREE.Light[]
}

const LAYER_ID = 'film-props'

function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function people(list: { x: number; z: number; rot: number; pose: Pose; sign?: string; seed: number; vest?: boolean }[]) {
  const group = new THREE.Group()
  const all: Person[] = list.map((p) => {
    const person = makePerson(p.seed, p.pose, { sign: p.sign ? makeSign(p.sign, ['#ffffff', '#ffe08a', '#ffd1c4'][p.seed % 3]) : undefined })
    if (p.vest) {
      // Workers: an orange vest and a yellow helmet
      person.root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && mesh.geometry.type === 'LatheGeometry') mesh.material = mat(0xff7a1a, { roughness: 0.6, emissive: 0x331500 })
      })
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd21a, { roughness: 0.4 }))
      helmet.position.y = 1.86
      person.root.add(helmet)
    }
    person.root.position.set(p.x, 0, p.z)
    person.root.rotation.y = p.rot
    group.add(person.root)
    return person
  })
  return { group, all }
}

/** Sparks or fire: points that rise, fade and start again. */
function particles(count: number, color: number, size: number, spawn: (i: number, out: THREE.Vector3) => void, velocity: (i: number, out: THREE.Vector3) => void, life: number) {
  const positions = new Float32Array(count * 3)
  const vel = new Float32Array(count * 3)
  const age = new Float32Array(count)
  const tmp = new THREE.Vector3()
  const reset = (i: number) => {
    spawn(i, tmp)
    positions.set([tmp.x, tmp.y, tmp.z], i * 3)
    velocity(i, tmp)
    vel.set([tmp.x, tmp.y, tmp.z], i * 3)
    age[i] = 0
  }
  for (let i = 0; i < count; i++) {
    reset(i)
    age[i] = Math.random() * life
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }))
  const update = (dt: number, gravity = -9.8) => {
    for (let i = 0; i < count; i++) {
      age[i] += dt
      if (age[i] > life) reset(i)
      vel[i * 3 + 1] += gravity * dt
      positions[i * 3] += vel[i * 3] * dt
      positions[i * 3 + 1] += vel[i * 3 + 1] * dt
      positions[i * 3 + 2] += vel[i * 3 + 2] * dt
    }
    geometry.attributes.position.needsUpdate = true
  }
  return { points, update }
}

function protest(chants: string[]): Built {
  const r = seeded(9300)
  const list: Parameters<typeof people>[0] = []
  for (let i = 0; i < 64; i++) {
    const row = Math.floor(i / 11)
    const pose: Pose = r() < 0.35 ? 'sign' : r() < 0.6 ? 'fist' : 'march'
    list.push({ x: (i % 11) * 1.0 - 5 + (r() - 0.5) * 0.5, z: row * 1.1 - 3 + (r() - 0.5) * 0.4, rot: Math.PI + (r() - 0.5) * 0.5, pose, sign: pose === 'sign' ? chants[i % chants.length] : undefined, seed: 200 + i })
  }
  const { group, all } = people(list)
  // A touch larger than life, so the crowd reads from the camera's height
  group.scale.setScalar(1.35)
  // Burning flares held up in the crowd, with smoke
  const lights: THREE.Light[] = []
  const flares = [[-3, -1], [1.5, 0.5], [4, -2.5], [-1, 2.5]].map(([x, z]) => {
    const light = new THREE.PointLight(0xff3a1a, 18, 16, 1.6)
    light.position.set(x, 2.4, z)
    lights.push(light)
    group.add(light)
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff7040 }))
    flame.position.set(x, 2.25, z)
    group.add(flame)
    const sparks = particles(40, 0xff6a30, 0.12, (_i, o) => o.set(x, 2.25, z), (_i, o) => o.set((Math.random() - 0.5) * 1.2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2), 1.2)
    group.add(sparks.points)
    return { light, sparks }
  })
  return {
    group,
    lights,
    update: (t, dt) => {
      for (const p of all) p.update(t)
      flares.forEach((f, i) => {
        f.light.intensity = 14 + Math.sin(t * 17 + i) * 4 + Math.sin(t * 43 + i * 2) * 3
        f.sparks.update(dt, -2)
      })
      // The crowd moves slowly forward down the street
      group.position.z = Math.sin(t * 0.2) * 0.4 - t * 0.15
    },
  }
}

function construction(): Built {
  const group = new THREE.Group()
  const yellow = mat(0xf2b632, { roughness: 0.5, metalness: 0.3 })
  const dark = mat(0x2a2f36, { roughness: 0.6, metalness: 0.4 })
  // A tower crane: a lattice mast (beams), a turning jib, a counter-weight and a swinging load
  const crane = new THREE.Group()
  for (let y = 0; y < 22; y += 2) {
    for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2, 0.1), yellow)
      post.position.set(x, y + 1, z)
      crane.add(post)
    }
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), yellow)
    brace.position.set(0, y + 1, 0.6)
    brace.rotation.z = 0.85
    crane.add(brace)
  }
  const top = new THREE.Group()
  top.position.y = 22
  const jib = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 0.7), yellow)
  jib.position.x = 7
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 1.4), dark)
  counter.position.set(-4.5, -0.6, 0)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), mat(0xf0f0f0, { roughness: 0.4 }))
  cab.position.set(0.9, -0.9, 0)
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 12, 6), dark)
  cable.position.set(14, -6, 0)
  const load = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.5), mat(0x8a96a6, { metalness: 0.6, roughness: 0.4 }))
  load.position.set(14, -12.2, 0)
  top.add(jib, counter, cab, cable, load)
  crane.add(top)
  crane.position.set(-6, 0, -4)
  crane.traverse((o) => { o.castShadow = true })
  group.add(crane)
  // Cones and barriers around the site
  const cone = new THREE.ConeGeometry(0.25, 0.75, 14)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const c = new THREE.Mesh(cone, mat(0xff6a10, { roughness: 0.5 }))
    c.position.set(Math.cos(a) * 6, 0.37, Math.sin(a) * 6)
    group.add(c)
  }
  for (const [x, z, rot] of [[0, 6.2, 0], [0, -6.2, 0], [6.2, 0, Math.PI / 2], [-6.2, 0, Math.PI / 2]]) {
    const barrier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.5, 0.12), mat(0xf4f4f4, { roughness: 0.5 }))
    barrier.position.set(x, 0.75, z)
    barrier.rotation.y = rot
    group.add(barrier)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.16, 0.13), mat(0xd62612))
    stripe.position.set(x, 0.75, z)
    stripe.rotation.y = rot
    group.add(stripe)
  }
  // Dug-up ground and a stack of pipes
  const pit = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.25, 24), mat(0x4a3a2a, { roughness: 1 }))
  pit.position.y = 0.1
  group.add(pit)
  for (let i = 0; i < 5; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 4, 16), mat(0x6a6f78, { metalness: 0.5, roughness: 0.5 }))
    pipe.rotation.z = Math.PI / 2
    pipe.position.set(3.5, 0.3 + (i > 2 ? 0.55 : 0), -2 + (i % 3) * 0.62 + (i > 2 ? 0.3 : 0))
    group.add(pipe)
  }
  const crew = people([
    { x: 1, z: 1.5, rot: -2.4, pose: 'gesture', seed: 501, vest: true },
    { x: -1.5, z: 0.6, rot: 0.8, pose: 'idle', seed: 502, vest: true },
    { x: 0.3, z: -1.6, rot: 3.1, pose: 'write', seed: 503, vest: true },
  ])
  group.add(crew.group)
  // Welding sparks with their bright flicker
  const weld = new THREE.PointLight(0x9fd8ff, 0, 10, 1.8)
  weld.position.set(-1.6, 0.6, -1)
  const sparks = particles(70, 0xffd080, 0.08, (_i, o) => o.set(-1.6, 0.5, -1), (_i, o) => o.set((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4), 0.9)
  group.add(weld, sparks.points)
  return {
    group,
    lights: [weld],
    update: (t, dt) => {
      top.rotation.y = Math.sin(t * 0.25) * 0.6
      load.position.x = 14 + Math.sin(t * 0.9) * 0.3
      for (const p of crew.all) p.update(t)
      weld.intensity = Math.random() < 0.6 ? 8 + Math.random() * 10 : 0
      sparks.update(dt)
    },
  }
}

function bursts(count: number, low = false): Built {
  const group = new THREE.Group()
  const shells = Array.from({ length: count }, (_, k) => {
    const color = new THREE.Color().setHSL((k * 0.17) % 1, 0.9, 0.6)
    // Over the city, or (for a finished repair) low over the street
    const spread = low ? 30 : 120
    const origin = new THREE.Vector3((Math.random() - 0.5) * spread, low ? 18 + Math.random() * 14 : 60 + Math.random() * 40, (Math.random() - 0.5) * spread)
    const p = particles(90, color.getHex(), 2.6, (_i, o) => o.copy(origin), (_i, o) => o.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(14 + Math.random() * 6), 2 + k * 0.15)
    group.add(p.points)
    return p
  })
  const flash = new THREE.PointLight(0xffd8a0, 0, 400, 1)
  flash.position.set(0, 80, 0)
  group.add(flash)
  return { group, lights: [flash], update: (t, dt) => { shells.forEach((s) => s.update(dt, -3)); flash.intensity = Math.max(0, Math.sin(t * 2.4)) * 600 } }
}

function falling(kind: 'snow' | 'rain' | 'money'): Built {
  const group = new THREE.Group()
  const area = kind === 'money' ? 18 : 220
  const count = kind === 'money' ? 0 : kind === 'snow' ? 2500 : 3500
  const lights: THREE.Light[] = []
  let coins: THREE.InstancedMesh | null = null
  const fall = count ? particles(count, kind === 'snow' ? 0xffffff : 0xa8c8ff, kind === 'snow' ? 0.9 : 0.6,
    (_i, o) => o.set((Math.random() - 0.5) * area, 30 + Math.random() * 60, (Math.random() - 0.5) * area),
    (_i, o) => o.set(kind === 'snow' ? (Math.random() - 0.5) * 2 : 3, kind === 'snow' ? -2 - Math.random() * 2 : -30, 0), kind === 'snow' ? 30 : 3) : null
  if (fall) {
    ;(fall.points.material as THREE.PointsMaterial).blending = THREE.NormalBlending
    group.add(fall.points)
  }
  // Coins: real little discs that spin as they fall
  const states: { y: number; v: number; x: number; z: number; s: number }[] = []
  if (kind === 'money') {
    coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.14, 20), mat(0xffc94a, { metalness: 0.9, roughness: 0.25, emissive: 0x4a3000 }), 160)
    for (let i = 0; i < 160; i++) states.push({ y: 5 + Math.random() * 30, v: 3 + Math.random() * 4, x: (Math.random() - 0.5) * area, z: (Math.random() - 0.5) * area, s: Math.random() * 6 })
    group.add(coins)
  }
  let lightning: THREE.DirectionalLight | null = null
  if (kind === 'rain') {
    lightning = new THREE.DirectionalLight(0xdfe8ff, 0)
    lightning.position.set(40, 120, 20)
    lights.push(lightning)
    group.add(lightning)
  }
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  return {
    group,
    lights,
    update: (t, dt) => {
      fall?.update(dt, 0)
      if (coins) {
        states.forEach((c, i) => {
          c.y -= c.v * dt
          if (c.y < 0.1) c.y = 25 + Math.random() * 10
          q.setFromEuler(new THREE.Euler(t * c.s, t * 2 + i, 0))
          m.compose(new THREE.Vector3(c.x, c.y, c.z), q, new THREE.Vector3(1, 1, 1))
          coins!.setMatrixAt(i, m)
        })
        coins.instanceMatrix.needsUpdate = true
      }
      if (lightning) {
        const flick = Math.sin(t * 1.9) > 0.97 || Math.sin(t * 3.7 + 1) > 0.985
        lightning.intensity = flick ? 9 : lightning.intensity * 0.7
      }
    },
  }
}

function reporters(): Built {
  const crowd = people(Array.from({ length: 12 }, (_, i) => ({ x: Math.cos((i / 12) * Math.PI) * 7 - 0, z: 6 + Math.sin((i / 12) * Math.PI) * 2.5, rot: Math.PI, pose: (i % 2 ? 'phone' : 'idle') as Pose, seed: 700 + i })))
  const flashes = [-4, 0, 4].map((x) => {
    const l = new THREE.PointLight(0xffffff, 0, 25, 1.5)
    l.position.set(x, 2.2, 6)
    crowd.group.add(l)
    return l
  })
  return { group: crowd.group, lights: flashes, update: (t) => { for (const p of crowd.all) p.update(t); flashes.forEach((f, i) => { f.intensity = Math.sin(t * 6.3 + i * 2.2) > 0.97 ? 120 : f.intensity * 0.6 }) } }
}

function build(kind: PropKind, chants: string[]): Built {
  switch (kind) {
    case 'protest': return protest(chants)
    case 'construction': return construction()
    case 'done':
    case 'fireworks': return bursts(kind === 'done' ? 4 : 8, kind === 'done')
    case 'snow': return falling('snow')
    case 'lightning': return falling('rain')
    case 'money': return falling('money')
    case 'flashes': return reporters()
  }
}

/**
 * Shows a prop at a place on the map until the returned function is called. The props share one
 * Three.js renderer on the map's own WebGL context.
 */
export function showProps(map: MapLibreMap, kind: PropKind, center: [number, number], chants: string[] = []): () => void {
  const built = build(kind, chants)
  const origin = MercatorCoordinate.fromLngLat(center, 0)
  const scale = origin.meterInMercatorCoordinateUnits()
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xbfd2ff, 0x3a2a1a, 1.1))
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.6)
  sun.position.set(30, 60, 40)
  scene.add(sun, built.group)
  const camera = new THREE.Camera()
  let renderer: THREE.WebGLRenderer | null = null
  const start = performance.now()
  let last = start
  const transform = new THREE.Matrix4()
    .makeTranslation(origin.x, origin.y, origin.z ?? 0)
    .scale(new THREE.Vector3(scale, -scale, scale))
    .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))

  const layer: CustomLayerInterface = {
    id: LAYER_ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd: (_map, gl) => {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
    },
    render: (_gl, args: CustomRenderMethodInput) => {
      if (!renderer) return
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      built.update((now - start) / 1000, dt)
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(transform)
      renderer.resetState()
      renderer.render(scene, camera)
      map.triggerRepaint()
    },
    onRemove: () => {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && !mesh.geometry.userData.shared) mesh.geometry.dispose()
        if ((o as THREE.Points).isPoints) (o as THREE.Points).geometry.dispose()
      })
      renderer?.dispose()
      renderer = null
    },
  }
  if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
  // Under the street names, among the buildings
  map.addLayer(layer, map.getLayer('road-labels') ? 'road-labels' : undefined)
  return () => {
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
  }
}
