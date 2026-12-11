import * as THREE from 'three'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import { makePerson, makeSign, mat, type Person, type Pose } from './people'

// Film props drawn in 3D on the real map, in the real street: a protesting crowd, a construction
// site with a crane, fireworks, snow, rain with lightning, falling coins, reporters with flashes.
// One custom layer shares the map's depth, so the city's buildings hide what stands behind them.

export type PropKind =
  | 'protest' | 'construction' | 'done' | 'fireworks' | 'snow' | 'lightning' | 'money' | 'flashes'
  | 'volunteers' | 'ribbon' | 'lamps' | 'sensors' | 'voting' | 'cleanup' | 'speech' | 'bulldozer' | 'statue' | 'visitors'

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

function people(list: { x: number; z: number; rot: number; pose: Pose; sign?: string; seed: number; vest?: boolean | number }[]) {
  const group = new THREE.Group()
  const all: Person[] = list.map((p) => {
    const person = makePerson(p.seed, p.pose, { sign: p.sign ? makeSign(p.sign, ['#ffffff', '#ffe08a', '#ffd1c4'][p.seed % 3]) : undefined })
    if (p.vest) {
      // Workers: an orange vest and a yellow helmet; volunteers: a coloured vest
      const color = typeof p.vest === 'number' ? p.vest : 0xff7a1a
      person.root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && mesh.geometry.type === 'LatheGeometry') mesh.material = mat(color, { roughness: 0.6, emissive: new THREE.Color(color).multiplyScalar(0.18).getHex() })
      })
    }
    if (p.vest === true) {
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

/** A young tree: a trunk and two layers of leaves. */
function tree(x: number, z: number, h = 1, lying = false) {
  const t = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * h, 0.14 * h, 2.2 * h, 8), mat(0x5a3d26, { roughness: 0.9 }))
  trunk.position.y = 1.1 * h
  const leaves = mat(0x3f8f3a, { roughness: 0.8 })
  const a = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * h, 1), leaves)
  a.position.y = 2.6 * h
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8 * h, 1), mat(0x4fa346, { roughness: 0.8 }))
  b.position.set(0.3 * h, 3.3 * h, 0.1)
  t.add(trunk, a, b)
  t.position.set(x, 0, z)
  if (lying) t.rotation.z = Math.PI / 2 - 0.08
  return t
}

function volunteers(): Built {
  const crew = people(Array.from({ length: 12 }, (_, i) => ({
    x: (i % 4) * 2.6 - 4 + Math.sin(i) * 0.6, z: Math.floor(i / 4) * 2.4 - 2.4, rot: i * 1.7,
    pose: (['write', 'gesture', 'idle', 'hand'] as Pose[])[i % 4], seed: 900 + i, vest: 0x2fbf5a,
  })))
  const group = crew.group
  // Young trees just planted, with fresh soil, and full bags of rubbish ready to go
  const soil = mat(0x4a3622, { roughness: 1 })
  const planted: THREE.Group[] = []
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) * 5 - 5 + (i % 2) * 0.8
    const z = Math.floor(i / 3) * 4.6 - 4.6 + 1.2
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), soil)
    mound.scale.y = 0.35
    mound.position.set(x + 1.3, 0, z)
    const t = tree(x + 1.3, z, 0.75)
    planted.push(t)
    group.add(mound, t)
  }
  const bag = mat(0x15171a, { roughness: 0.35, metalness: 0.1 })
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), bag)
    b.scale.set(1, 1.25, 1)
    b.position.set(6 + (i % 3) * 0.55, 0.38, -1 + Math.floor(i / 3) * 0.6)
    group.add(b)
  }
  return {
    group,
    update: (t) => {
      for (const p of crew.all) p.update(t)
      // The young trees grow into place
      planted.forEach((tr, i) => tr.scale.setScalar(Math.min(1, Math.max(0.05, (t - i * 0.25) / 1.2))))
    },
  }
}

function ribbon(): Built {
  const group = new THREE.Group()
  const chrome = mat(0xd8dde4, { metalness: 0.9, roughness: 0.2 })
  for (const x of [-3, 3]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 12), chrome)
    post.position.set(x, 0.6, 0)
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 16), chrome)
    foot.position.set(x, 0.03, 0)
    group.add(post, foot)
  }
  const red = mat(0xd4142a, { roughness: 0.45, emissive: 0x3a0005 })
  const halves = [-1, 1].map((side) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 3, 1.12, 0)
    const band = new THREE.Mesh(new THREE.BoxGeometry(3, 0.14, 0.01), red)
    band.position.x = -side * 1.5
    pivot.add(band)
    group.add(pivot)
    return pivot
  })
  const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(0.16, 0.05, 40, 6, 2, 3), red)
  bow.position.set(0, 1.12, 0.02)
  group.add(bow)
  const mayor = makePerson(4242, 'hand')
  mayor.root.position.set(0.5, 0, -0.8)
  const guests = people(Array.from({ length: 14 }, (_, i) => {
    const a = (i / 13) * Math.PI
    return { x: Math.cos(a) * 6, z: -2.5 - Math.sin(a) * 2.5 - (i % 2) * 1.2, rot: Math.atan2(-Math.cos(a), Math.sin(a) + 1), pose: (i % 3 === 0 ? 'phone' : i % 3 === 1 ? 'hand' : 'idle') as Pose, seed: 960 + i }
  }))
  // A welcome mat to cut over: a red carpet up to the ribbon
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.02, 8), mat(0x8a0f1d, { roughness: 0.9 }))
  carpet.position.set(0, 0.01, 3.5)
  group.add(mayor.root, guests.group, carpet)
  const flashes = [-4, 4].map((x) => {
    const l = new THREE.PointLight(0xffffff, 0, 18, 1.5)
    l.position.set(x, 2, -3)
    group.add(l)
    return l
  })
  const confetti = particles(160, 0xffd34a, 0.14, (_i, o) => o.set(0, 1.4, 0), (_i, o) => o.set((Math.random() - 0.5) * 7, 4 + Math.random() * 5, (Math.random() - 0.5) * 7), 2.4)
  confetti.points.visible = false
  group.add(confetti.points)
  const CUT = 2.4
  return {
    group,
    lights: flashes,
    update: (t, dt) => {
      mayor.update(t)
      for (const p of guests.all) p.update(t)
      const after = Math.max(0, t - CUT)
      // Cut! Each half of the ribbon falls from its post
      halves.forEach((h, i) => { h.rotation.z = (i ? -1 : 1) * Math.min(1.45, after * after * 3) })
      bow.visible = after === 0
      confetti.points.visible = after > 0
      if (after > 0) confetti.update(dt, -5)
      flashes.forEach((f, i) => { f.intensity = (after > 0 && after < 1.6 && Math.sin(t * 9 + i * 2) > 0.8) || Math.sin(t * 5.1 + i) > 0.985 ? 90 : f.intensity * 0.6 })
    },
  }
}

function lamps(): Built {
  const group = new THREE.Group()
  const pole = mat(0x2d333b, { metalness: 0.7, roughness: 0.4 })
  const items = Array.from({ length: 10 }, (_, i) => {
    const side = i % 2 ? 1 : -1
    const x = Math.floor(i / 2) * 5.5 - 11
    const lamp = new THREE.Group()
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 6, 8), pole)
    post.position.y = 3
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.2), pole)
    arm.position.set(0, 5.95, -side * 0.55)
    const glow = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff1cc, emissiveIntensity: 0 })
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.7), glow)
    head.position.set(0, 5.88, -side * 1.05)
    // The cone of light on the street, drawn as soft glowing air
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 5.8, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    beam.position.set(0, 2.95, -side * 1.05)
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }))
    pool.rotation.x = -Math.PI / 2
    pool.position.set(0, 0.03, -side * 1.05)
    lamp.add(post, arm, head, beam, pool)
    lamp.position.set(x, 0, side * 6)
    group.add(lamp)
    return { glow, beam, pool, at: 0.35 + Math.floor(i / 2) * 0.32 }
  })
  const lights = [0, 4, 8].map((i) => {
    const l = new THREE.PointLight(0xffe2a8, 0, 14, 1.6)
    l.position.set(Math.floor(i / 2) * 5.5 - 11, 5.5, -6)
    group.add(l)
    return { l, at: items[i].at }
  })
  return {
    group,
    lights: lights.map((x) => x.l),
    update: (t) => {
      for (const it of items) {
        // Each lamp flickers on, then holds
        const k = t < it.at ? 0 : Math.min(1, (t - it.at) / 0.25) * (t - it.at < 0.18 && Math.sin(t * 90) > 0 ? 0.3 : 1)
        it.glow.emissiveIntensity = k * 3
        ;(it.beam.material as THREE.MeshBasicMaterial).opacity = k * 0.24
        ;(it.pool.material as THREE.MeshBasicMaterial).opacity = k * 0.7
      }
      for (const x of lights) x.l.intensity = t > x.at ? 40 : 0
    },
  }
}

function sensors(): Built {
  const group = new THREE.Group()
  const pole = mat(0x30363f, { metalness: 0.6, roughness: 0.4 })
  const nodes: THREE.Vector3[] = []
  const cores: THREE.Mesh[] = []
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2
    const r = 9 + (i % 3) * 3
    const p = new THREE.Vector3(Math.cos(a) * r, 5.2, Math.sin(a) * r)
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 5, 8), pole)
    post.position.set(p.x, 2.5, p.z)
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0x5ff2ff }))
    core.position.copy(p)
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x3fd8ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }))
    halo.position.copy(p)
    group.add(post, core, halo)
    nodes.push(p)
    cores.push(halo)
  }
  // Links between the sensors, with pulses of data running along them
  const links: [THREE.Vector3, THREE.Vector3][] = nodes.map((p, i) => [p, nodes[(i + 1) % nodes.length]])
  nodes.forEach((p, i) => { if (i % 3 === 0) links.push([p, new THREE.Vector3(0, 9, 0)]) })
  const lineGeo = new THREE.BufferGeometry().setFromPoints(links.flat())
  group.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x46e0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })))
  const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshBasicMaterial({ color: 0x9ff7ff, wireframe: true }))
  hub.position.set(0, 9, 0)
  group.add(hub)
  const pulseGeo = new THREE.SphereGeometry(0.16, 8, 6)
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const pulses = links.map((_, i) => {
    const m = new THREE.Mesh(pulseGeo, pulseMat)
    group.add(m)
    return { m, off: i * 0.37 }
  })
  const glow = new THREE.PointLight(0x46e0ff, 30, 30, 1.4)
  glow.position.set(0, 8, 0)
  group.add(glow)
  return {
    group,
    lights: [glow],
    update: (t) => {
      cores.forEach((c, i) => c.scale.setScalar(1 + Math.sin(t * 4 + i) * 0.25))
      pulses.forEach((p, i) => { const k = (t * 0.8 + p.off) % 1; p.m.position.lerpVectors(links[i][0], links[i][1], k) })
      hub.rotation.y = t * 0.8
      hub.rotation.x = t * 0.3
    },
  }
}

/** A board with three bars that grow as the votes come in. */
function resultsBoard() {
  const board = new THREE.Group()
  const frame = new THREE.Mesh(new THREE.BoxGeometry(6, 3.6, 0.2), mat(0x16202c, { roughness: 0.5 }))
  frame.position.y = 4
  const legs = [-2.4, 2.4].map((x) => {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), mat(0x2d333b, { metalness: 0.6 }))
    l.position.set(x, 1.2, 0)
    return l
  })
  board.add(frame, ...legs)
  const colors = [0x48d17a, 0xffc94a, 0x5aa8ff]
  const bars = colors.map((c, i) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 0.1), new THREE.MeshBasicMaterial({ color: c }))
    bar.position.set(-1.8 + i * 1.8, 2.5, 0.16)
    bar.scale.y = 0.01
    board.add(bar)
    return bar
  })
  return { board, bars }
}

function voting(): Built {
  const crowd = people(Array.from({ length: 42 }, (_, i) => ({
    x: (i % 7) * 1.3 - 3.9 + (Math.floor(i / 7) % 2) * 0.5, z: Math.floor(i / 7) * 1.3 + 1.5, rot: Math.PI + (Math.sin(i * 7.1) * 0.3),
    pose: (i % 5 < 3 ? 'hand' : i % 5 === 3 ? 'phone' : 'idle') as Pose, seed: 1100 + i,
  })))
  const { board, bars } = resultsBoard()
  board.position.z = -2
  crowd.group.add(board)
  const share = [0.95, 0.6, 0.38]
  return { group: crowd.group, update: (t) => { for (const p of crowd.all) p.update(t); bars.forEach((b, i) => { const h = Math.min(1, t / 3) * share[i] * 2.6; b.scale.y = Math.max(0.01, h); b.position.y = 2.25 + h / 2 }) } }
}

function cleanup(): Built {
  const group = new THREE.Group()
  const truck = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(5, 2.4, 2.3), mat(0x2f8f4e, { roughness: 0.5, metalness: 0.2 }))
  body.position.set(-0.6, 1.75, 0)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2, 2.3), mat(0xf2f2f2, { roughness: 0.4 }))
  cab.position.set(2.75, 1.55, 0)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 2), mat(0x1a2530, { metalness: 0.8, roughness: 0.1 }))
  glass.position.set(3.61, 2, 0)
  const wheel = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 16)
  const tyre = mat(0x111111, { roughness: 0.9 })
  const wheels = [[-2.2, 1.1], [-2.2, -1.1], [0.6, 1.1], [0.6, -1.1], [2.8, 1.1], [2.8, -1.1]].map(([x, z]) => {
    const w = new THREE.Mesh(wheel, tyre)
    w.rotation.x = Math.PI / 2
    w.position.set(x, 0.5, z)
    truck.add(w)
    return w
  })
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffa000 }))
  beacon.position.set(2.75, 2.65, 0)
  const flash = new THREE.PointLight(0xffa000, 0, 12, 1.6)
  flash.position.copy(beacon.position)
  truck.add(body, cab, glass, beacon, flash)
  truck.position.z = 2.5
  group.add(truck)
  const crew = people([
    { x: -4, z: -1.2, rot: 0.4, pose: 'idle', seed: 1201, vest: true },
    { x: -1, z: -2, rot: -0.6, pose: 'idle', seed: 1202, vest: true },
    { x: 2.5, z: -1.4, rot: 2.6, pose: 'gesture', seed: 1203, vest: true },
    { x: 5, z: -2.3, rot: 1.2, pose: 'idle', seed: 1204, vest: true },
  ])
  // Brooms in their hands
  const stick = mat(0x9a7448, { roughness: 0.8 })
  const brooms = crew.all.filter((_, i) => i !== 2).map((p) => {
    const broom = new THREE.Group()
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), stick)
    handle.position.y = 0.75
    const brush = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.12), mat(0xd9b24a, { roughness: 1 }))
    broom.add(handle, brush)
    broom.position.set(0.3, 0.05, 0.35)
    broom.rotation.x = -0.45
    p.root.add(broom)
    return broom
  })
  group.add(crew.group)
  const dust = particles(60, 0xcab89a, 0.18, (i, o) => o.set([-4, -1, 5][i % 3] + 0.3, 0.1, [-1.2, -2, -2.3][i % 3] + 0.6), (_i, o) => o.set((Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 1.5), 1.4)
  ;(dust.points.material as THREE.PointsMaterial).blending = THREE.NormalBlending
  ;(dust.points.material as THREE.PointsMaterial).opacity = 0.5
  group.add(dust.points)
  return {
    group,
    lights: [flash],
    update: (t, dt) => {
      truck.position.x = -14 + t * 2.2
      wheels.forEach((w) => { w.rotation.y = -t * 4.4 })
      flash.intensity = Math.sin(t * 12) > 0 ? 20 : 0
      for (const p of crew.all) p.update(t)
      brooms.forEach((b, i) => { b.rotation.z = Math.sin(t * 5 + i) * 0.45 })
      dust.update(dt, -0.4)
    },
  }
}

function speech(chants: string[]): Built {
  const group = new THREE.Group()
  const stage = new THREE.Mesh(new THREE.BoxGeometry(5, 0.6, 3), mat(0x2a2d33, { roughness: 0.7 }))
  stage.position.set(0, 0.3, -5)
  const lectern = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.15, 0.5), mat(0x6b4a2f, { roughness: 0.5 }))
  lectern.position.set(0, 1.18, -4.2)
  const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.45, 6), mat(0x111111))
  mic.position.set(0, 1.95, -4.1)
  mic.rotation.x = 0.5
  const mayor = makePerson(4242, 'gesture')
  mayor.root.position.set(0, 0.6, -4.8)
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 6), mat(0xcfd4da, { metalness: 0.8 }))
  flagPole.position.set(2.2, 2.4, -6)
  const stripes = [0xffffff, 0x00966e, 0xd62612].map((c, i) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.28, 8, 1), mat(c, { side: THREE.DoubleSide, roughness: 0.7 }))
    f.position.set(2.92, 3.95 - i * 0.28, -6)
    return f
  })
  group.add(stage, lectern, mic, mayor.root, flagPole, ...stripes)
  // The crowd listens: some still hold their signs, many raise a hand to ask
  const r = seeded(77)
  const crowd = people(Array.from({ length: 44 }, (_, i) => {
    const pose: Pose = i % 6 === 0 ? 'sign' : r() < 0.4 ? 'hand' : r() < 0.5 ? 'phone' : 'idle'
    return { x: (i % 11) * 1.0 - 5 + (r() - 0.5) * 0.4, z: Math.floor(i / 11) * 1.1 + (r() - 0.5) * 0.4, rot: Math.PI + (r() - 0.5) * 0.4, pose, sign: pose === 'sign' ? chants[i % chants.length] : undefined, seed: 1300 + i }
  }))
  group.add(crowd.group)
  const spot = new THREE.SpotLight(0xfff0d0, 260, 30, 0.5, 0.6, 1.4)
  spot.position.set(0, 9, 2)
  spot.target = mayor.root
  group.add(spot)
  group.scale.setScalar(1.3)
  return {
    group,
    lights: [spot],
    update: (t) => {
      mayor.update(t)
      for (const p of crowd.all) p.update(t)
      stripes.forEach((f, i) => {
        const pos = f.geometry.attributes.position as THREE.BufferAttribute
        for (let v = 0; v < pos.count; v++) pos.setZ(v, Math.sin(t * 4 + pos.getX(v) * 3 + i) * 0.08 * (pos.getX(v) + 0.7))
        pos.needsUpdate = true
      })
    },
  }
}

function bulldozer(): Built {
  const group = new THREE.Group()
  const yellow = mat(0xf2b01e, { roughness: 0.45, metalness: 0.3 })
  const dark = mat(0x22262b, { roughness: 0.7, metalness: 0.4 })
  const dozer = new THREE.Group()
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 2.2), yellow)
  body.position.y = 1.4
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 1.8), yellow)
  cab.position.set(-0.6, 2.75, 0)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.8, 1.6), mat(0x1a2530, { metalness: 0.8, roughness: 0.1 }))
  glass.position.set(-0.6, 2.9, 0)
  const tracks = [-1.15, 1.15].map((z) => {
    const tr = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.8, 0.5), dark)
    tr.position.set(0, 0.4, z)
    return tr
  })
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.2, 3.2), dark)
  blade.position.set(2.3, 0.7, 0)
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.8, 8), dark)
  exhaust.position.set(0.8, 2.4, 0.6)
  dozer.add(body, cab, glass, ...tracks, blade, exhaust)
  group.add(dozer)
  const smoke = particles(50, 0x55585e, 0.5, (_i, o) => o.copy(dozer.position).add(new THREE.Vector3(0.8, 2.9, 0.6)), (_i, o) => o.set(Math.random() * 0.4, 1.4 + Math.random(), (Math.random() - 0.5) * 0.4), 2)
  ;(smoke.points.material as THREE.PointsMaterial).blending = THREE.NormalBlending
  ;(smoke.points.material as THREE.PointsMaterial).opacity = 0.45
  group.add(smoke.points)
  // The park: trees still standing, trees already down, and a builder's fence going up
  for (let i = 0; i < 8; i++) group.add(tree(4 + (i % 4) * 3.2, Math.floor(i / 4) * 4 - 2, 1.1))
  for (let i = 0; i < 3; i++) group.add(tree(-3 - i * 2.5, -2 + i * 1.6, 1, true))
  const fence = mat(0x9aa3ad, { metalness: 0.5, roughness: 0.5 })
  for (let i = 0; i < 8; i++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2, 0.05), fence)
    panel.position.set(-9 + i * 2.5, 1, -6)
    group.add(panel)
  }
  const sign = makeSign('ПРОДАДЕНО', '#ffe08a')
  sign.position.set(-4, 2.6, -5.9)
  sign.scale.setScalar(1.6)
  group.add(sign)
  return {
    group,
    update: (t, dt) => {
      dozer.position.x = -6 + Math.min(t, 4) * 1.6 - Math.max(0, t - 4) * 0.5
      blade.position.y = 0.6 + Math.sin(t * 2) * 0.08
      smoke.update(dt, 0.2)
    },
  }
}

function statue(): Built {
  const group = new THREE.Group()
  const stone = mat(0xbfb6a6, { roughness: 0.8 })
  const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.6, 4.2), stone)
  base.position.y = 0.3
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3, 2.6), stone)
  plinth.position.y = 2.1
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.02), mat(0xc9a14a, { metalness: 0.9, roughness: 0.25 }))
  plate.position.set(0, 2.2, 1.31)
  group.add(base, plinth, plate)
  // The mayor in bronze, three times larger than life
  const hero = makePerson(4242, 'gesture')
  const bronze = mat(0x8a5a2b, { metalness: 0.85, roughness: 0.32 })
  hero.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = bronze })
  hero.root.scale.setScalar(3)
  hero.root.position.y = 3.6
  group.add(hero.root)
  const press = reporters()
  press.group.position.z = 2
  group.add(press.group)
  const up = new THREE.SpotLight(0xffd9a0, 300, 25, 0.45, 0.5, 1.4)
  up.position.set(0, 0.5, 6)
  up.target = hero.root
  group.add(up)
  return { group, lights: [...(press.lights ?? []), up], update: (t, dt) => { press.update(t, dt); hero.root.rotation.y = Math.sin(t * 0.2) * 0.05 } }
}

function visitors(): Built {
  const walkers = people(Array.from({ length: 22 }, (_, i) => ({ x: (i % 3) * 1.1 - 1.1, z: i * 1.3, rot: Math.PI, pose: (i % 4 === 0 ? 'phone' : 'march') as Pose, seed: 1400 + i })))
  const doors = new THREE.Mesh(new THREE.BoxGeometry(4, 3.4, 0.2), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, emissive: 0xffd08a, emissiveIntensity: 1.6 }))
  doors.position.set(0, 1.7, -2)
  const welcome = makeSign('ДОБРЕ ДОШЛИ', '#ffffff')
  welcome.position.set(0, 4.1, -1.9)
  welcome.scale.setScalar(1.8)
  const warm = new THREE.PointLight(0xffc880, 40, 18, 1.5)
  warm.position.set(0, 3, 0)
  walkers.group.add(doors, welcome, warm)
  const start = walkers.all.map((p) => p.root.position.z)
  return {
    group: walkers.group,
    lights: [warm],
    update: (t) => walkers.all.forEach((p, i) => {
      p.update(t)
      // Walk to the open doors, then start again from the back of the line
      p.root.position.z = ((start[i] - t * 1.3) % 28 + 28) % 28
    }),
  }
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
    case 'volunteers': return volunteers()
    case 'ribbon': return ribbon()
    case 'lamps': return lamps()
    case 'sensors': return sensors()
    case 'voting': return voting()
    case 'cleanup': return cleanup()
    case 'speech': return speech(chants)
    case 'bulldozer': return bulldozer()
    case 'statue': return statue()
    case 'visitors': return visitors()
  }
}

/**
 * Shows a prop at a place on the map until the returned function is called. The props share one
 * Three.js renderer on the map's own WebGL context.
 */
/** How much open ground each prop needs around it, in metres. */
const ROOM: Record<PropKind, number> = {
  protest: 9, construction: 8, done: 4, fireworks: 0, snow: 0, lightning: 0, money: 6, flashes: 8,
  volunteers: 9, ribbon: 8, lamps: 8, sensors: 12, voting: 8, cleanup: 8, speech: 10, bulldozer: 10, statue: 9, visitors: 6,
}

/** Props drawn larger than life, so people read from the film camera's height above the street. */
const SIZE: Partial<Record<PropKind, number>> = {
  lamps: 1.4, sensors: 1.3, ribbon: 2.2, speech: 1.5, volunteers: 1.7, voting: 1.7, visitors: 1.9, cleanup: 1.6, statue: 1.4, bulldozer: 1.5, flashes: 1.6, construction: 1.2,
}

/** Moves a place to the nearest open ground (no prop standing inside a building). */
export function openSpot(map: MapLibreMap, kind: PropKind, center: [number, number]): [number, number] {
  if (!ROOM[kind]) return center
  const city = (map.getLayer('city-3d') as unknown as { implementation?: { openSpot?: (c: [number, number], clear: number) => [number, number] } } | undefined)?.implementation
  try {
    return city?.openSpot?.(center, ROOM[kind] * (SIZE[kind] ?? 1)) ?? center
  } catch {
    return center
  }
}

/** The camera heading nearest to `bearing` that sees the place over the roofs. */
export function clearBearing(map: MapLibreMap, center: [number, number], pitch: number, bearing: number, orbit = 0): number {
  const city = (map.getLayer('city-3d') as unknown as { implementation?: { viewBearing?: (c: [number, number], p: number, b: number, o: number) => number } } | undefined)?.implementation
  try {
    return city?.viewBearing?.(center, pitch, bearing, orbit) ?? bearing
  } catch {
    return bearing
  }
}

export function showProps(map: MapLibreMap, kind: PropKind, center: [number, number], chants: string[] = [], delayMs = 0): () => void {
  const built = build(kind, chants)
  built.group.scale.multiplyScalar(SIZE[kind] ?? 1)
  const origin = MercatorCoordinate.fromLngLat(center, 0)
  const scale = origin.meterInMercatorCoordinateUnits()
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xbfd2ff, 0x3a2a1a, 1.1))
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.6)
  sun.position.set(30, 60, 40)
  scene.add(sun, built.group)
  const camera = new THREE.Camera()
  let renderer: THREE.WebGLRenderer | null = null
  // The prop's own clock starts when the camera arrives (a ribbon is cut on screen, not mid-flight).
  const start = performance.now() + delayMs
  let last = performance.now()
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
      built.update(Math.max(0, (now - start) / 1000), dt)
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
