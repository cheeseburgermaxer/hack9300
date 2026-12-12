import * as THREE from 'three'
import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import { makePerson, makeSign, mat, type Person, type Pose } from './people'

// Film props drawn in 3D on the real map, in the real street: a protesting crowd, a construction
// site with a crane, fireworks, snow, rain with lightning, falling coins, reporters with flashes.
// One custom layer shares the map's depth, so the city's buildings hide what stands behind them.

export type PropKind =
  | 'protest' | 'construction' | 'done' | 'fireworks' | 'snow' | 'rain' | 'lightning' | 'money' | 'flashes'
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

/**
 * A big crowd for little cost: simple figures (coat, head, an arm or a sign up) in one instanced
 * draw each, bobbing as they march. The detailed people walk in front of them.
 */
function crowdBlock(count: number, cols: number, gap: number, seed: number, signs = 0.3) {
  const r = seeded(seed)
  const group = new THREE.Group()
  const coats = [0x2b3442, 0x4a2f2a, 0x3a4a3a, 0x5a5048, 0x1f2a3a, 0x6a2a2a, 0x3f3f46, 0x7a6a50]
  const skins = [0xe8c4a8, 0xd9a883, 0xc08a66, 0xf0d2bc]
  const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.22, 0.9, 4, 10), new THREE.MeshStandardMaterial({ roughness: 0.85 }), count)
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 12, 10), new THREE.MeshStandardMaterial({ roughness: 0.6 }), count)
  const arm = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.06, 0.55, 3, 6), new THREE.MeshStandardMaterial({ roughness: 0.85 }), count)
  const board = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.36, 0.03), new THREE.MeshStandardMaterial({ roughness: 0.8 }), count)
  const spots = Array.from({ length: count }, (_, i) => ({
    x: (i % cols) * gap - ((cols - 1) * gap) / 2 + (r() - 0.5) * gap * 0.6,
    z: Math.floor(i / cols) * gap + (r() - 0.5) * gap * 0.5,
    h: 0.92 + r() * 0.16, phase: r() * Math.PI * 2, raise: r(), sign: r() < signs,
  }))
  const c = new THREE.Color()
  spots.forEach((_p, i) => {
    body.setColorAt(i, c.setHex(coats[Math.floor(r() * coats.length)]))
    head.setColorAt(i, c.setHex(skins[Math.floor(r() * skins.length)]))
    arm.setColorAt(i, c.setHex(coats[Math.floor(r() * coats.length)]))
    board.setColorAt(i, c.setHex([0xffffff, 0xffe08a, 0xffd1c4, 0xd8f0ff][i % 4]))
  })
  group.add(body, head, arm, board)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const v = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0)
  const update = (t: number) => {
    spots.forEach((p, i) => {
      const bob = Math.abs(Math.sin(t * 3.2 + p.phase)) * 0.06
      const sway = Math.sin(t * 1.6 + p.phase) * 0.05
      q.setFromEuler(e.set(0, 0, sway))
      m.compose(v.set(p.x, 0.68 * p.h + bob, p.z), q, one.set(1, p.h, 1))
      body.setMatrixAt(i, m)
      m.compose(v.set(p.x + sway * 0.6, 1.42 * p.h + bob, p.z), q, one.set(1, 1, 1))
      head.setMatrixAt(i, m)
      // A fist or a sign goes up and down with the chant
      const up = 0.5 + 0.5 * Math.sin(t * 2.4 + p.phase)
      const lift = p.raise > 0.45 ? up * 0.25 : 0
      m.compose(v.set(p.x + 0.26, 1.45 * p.h + bob + lift, p.z), q.setFromEuler(e.set(0, 0, -0.15)), one.set(1, 1, 1))
      arm.setMatrixAt(i, p.raise > 0.45 || p.sign ? m : hidden)
      m.compose(v.set(p.x + 0.3, 1.95 * p.h + bob + lift, p.z), q.setFromEuler(e.set(0, 0, sway * 2)), one.set(1, 1, 1))
      board.setMatrixAt(i, p.sign ? m : hidden)
    })
    for (const mesh of [body, head, arm, board]) mesh.instanceMatrix.needsUpdate = true
  }
  update(0)
  return { group, update }
}

/** A long banner carried by the front row. */
function banner(text: string, width: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 160
  const g = canvas.getContext('2d')!
  g.fillStyle = '#f4efe6'
  g.fillRect(0, 0, 1024, 160)
  g.fillStyle = '#b3261e'
  g.fillRect(0, 0, 1024, 18)
  g.fillRect(0, 142, 1024, 18)
  g.fillStyle = '#1b1b1b'
  g.font = 'bold 84px Jost, Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text.toUpperCase(), 512, 82, 980)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 0.16, 24, 2), new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.9 }))
  cloth.position.y = 1.9
  const poles = [-1, 1].map((side) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 6), mat(0x6b4a2a))
    pole.position.set((side * width) / 2, 1.2, 0)
    return pole
  })
  const group = new THREE.Group()
  group.add(cloth, ...poles)
  const pos = cloth.geometry.attributes.position as THREE.BufferAttribute
  const base = Float32Array.from(pos.array as Float32Array)
  const update = (t: number) => {
    for (let i = 0; i < pos.count; i++) pos.setZ(i, base[i * 3 + 2] + Math.sin(t * 2.2 + base[i * 3] * 0.9) * 0.12)
    pos.needsUpdate = true
  }
  return { group, update }
}

/** A Bulgarian flag on a pole that waves. */
function flag() {
  const group = new THREE.Group()
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.2, 6), mat(0xcfd4da, { metalness: 0.7 }))
  pole.position.y = 1.6
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 60
  const g = canvas.getContext('2d')!
  ;['#ffffff', '#00966e', '#d62612'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 20, 96, 20) })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.75, 12, 2), new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.8 }))
  cloth.position.set(0.62, 2.8, 0)
  group.add(pole, cloth)
  const pos = cloth.geometry.attributes.position as THREE.BufferAttribute
  const base = Float32Array.from(pos.array as Float32Array)
  const phase = Math.random() * 6
  const update = (t: number) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3] + 0.6
      pos.setZ(i, Math.sin(t * 4 + x * 4 + phase) * 0.12 * x)
    }
    pos.needsUpdate = true
  }
  return { group, update }
}

function protest(chants: string[]): Built {
  const r = seeded(9300)
  const group = new THREE.Group()
  // The front: detailed people under the banner, fists and signs up
  const list: Parameters<typeof people>[0] = []
  for (let i = 0; i < 36; i++) {
    const row = Math.floor(i / 12)
    const pose: Pose = row === 0 ? (i % 3 === 0 ? 'fist' : 'march') : r() < 0.4 ? 'sign' : r() < 0.6 ? 'fist' : 'march'
    list.push({ x: (i % 12) * 0.95 - 5.2 + (r() - 0.5) * 0.4, z: row * 1.05 + (r() - 0.5) * 0.3, rot: Math.PI + (r() - 0.5) * 0.35, pose, sign: pose === 'sign' ? chants[i % chants.length] : undefined, seed: 200 + i })
  }
  const front = people(list)
  group.add(front.group)
  const cloth = banner(chants[2] ?? chants[0] ?? '', 9)
  cloth.group.position.z = -0.55
  group.add(cloth.group)
  // Behind them, the street full of people as far as the camera sees
  const mass = crowdBlock(300, 14, 0.85, 31, 0.28)
  mass.group.position.z = 3.4
  group.add(mass.group)
  const flags = [[-4.5, 5], [3.5, 8], [-1, 12], [5, 15], [-5.5, 18], [1.5, 21]].map(([x, z]) => {
    const f = flag()
    f.group.position.set(x, 0, z)
    group.add(f.group)
    return f
  })
  // Burning flares with red light and drifting smoke
  const lights: THREE.Light[] = []
  const smokeMat = { color: 0x8a8f99 }
  const flares = [[-3, 1.5], [2, 4], [4.5, 9], [-2.5, 11], [0.5, 16], [-4, 20]].map(([x, z], k) => {
    const light = new THREE.PointLight(0xff3a1a, 22, 18, 1.6)
    light.position.set(x, 2.5, z)
    if (k < 4) {
      lights.push(light)
      group.add(light)
    }
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffa060 }))
    flame.position.set(x, 2.3, z)
    group.add(flame)
    const sparks = particles(36, 0xff6a30, 0.13, (_i, o) => o.set(x, 2.3, z), (_i, o) => o.set((Math.random() - 0.5) * 1.2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2), 1.1)
    const smoke = particles(40, smokeMat.color, 1.1, (_i, o) => o.set(x + (Math.random() - 0.5) * 0.3, 2.4, z), (_i, o) => o.set(0.4 + Math.random() * 0.5, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4), 4.5)
    const sm = smoke.points.material as THREE.PointsMaterial
    sm.blending = THREE.NormalBlending
    sm.opacity = 0.28
    group.add(sparks.points, smoke.points)
    return { light, sparks, smoke }
  })
  group.scale.setScalar(1.35)
  return {
    group,
    lights,
    update: (t, dt) => {
      for (const p of front.all) p.update(t)
      mass.update(t)
      cloth.update(t)
      flags.forEach((f) => f.update(t))
      flares.forEach((f, i) => {
        f.light.intensity = 18 + Math.sin(t * 17 + i) * 5 + Math.sin(t * 43 + i * 2) * 4
        f.sparks.update(dt, -2)
        f.smoke.update(dt, 0.15)
      })
      // The march moves slowly down the street
      group.position.z = -t * 0.35
    },
  }
}

function construction(opts: { lite?: boolean; crane?: boolean } = {}): Built {
  const group = new THREE.Group()
  // Lite (the live sites on the map): fewer parts in the mast and no flickering light of its own
  const step = opts.lite ? 4 : 2
  const yellow = mat(0xf2b632, { roughness: 0.5, metalness: 0.3 })
  const dark = mat(0x2a2f36, { roughness: 0.6, metalness: 0.4 })
  // A tower crane: a lattice mast (beams), a turning jib, a counter-weight and a swinging load
  const crane = new THREE.Group()
  for (let y = 0; y < 22; y += step) {
    for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, step, 0.1), yellow)
      post.position.set(x, y + step / 2, z)
      crane.add(post)
    }
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.06), yellow)
    brace.position.set(0, y + step / 2, 0.6)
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
  if (opts.crane !== false) group.add(crane)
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
  group.add(sparks.points)
  if (!opts.lite) group.add(weld)
  return {
    group,
    lights: opts.lite ? [] : [weld],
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

/** A soft white (or wet) cover on the ground, fading in at the edges. */
function groundCover(radius: number, color: string, opacity: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')!
  const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128)
  grad.addColorStop(0, color)
  grad.addColorStop(0.65, color)
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  // Uneven snow: lighter and darker patches
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '200,212,230'},${0.05 + Math.random() * 0.08})`
    g.beginPath()
    g.arc(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 18, 0, Math.PI * 2)
    g.fill()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshStandardMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, roughness: 0.9 })
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), material)
  disc.rotation.x = -Math.PI / 2
  disc.position.y = 0.06
  return { disc, show: (k: number) => { material.opacity = Math.min(1, k) * opacity } }
}

function falling(kind: 'snow' | 'rain' | 'money', strikes = true): Built {
  const group = new THREE.Group()
  const lights: THREE.Light[] = []
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const v = new THREE.Vector3()
  const sc = new THREE.Vector3()
  if (kind === 'snow') {
    // Real flakes: six-sided crystals that tumble, sway in the wind and settle into a white cover
    const count = 2600
    const flakes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb8c8e0, emissiveIntensity: 0.55, side: THREE.DoubleSide, roughness: 0.4 }), count)
    const st = Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 160, y: Math.random() * 70, z: (Math.random() - 0.5) * 160, v: 1.4 + Math.random() * 1.8, s: 0.35 + Math.random() * 0.55, p: Math.random() * 6, spin: 0.5 + Math.random() * 2 }))
    group.add(flakes)
    const cover = groundCover(80, 'rgba(244,248,255,1)', 0.82)
    group.add(cover.disc)
    // Snow piling up on the ground in soft drifts
    const drifts = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.95, emissive: 0x9fb0c8, emissiveIntensity: 0.2 }), 40)
    const driftAt = Array.from({ length: 40 }, () => ({ x: (Math.random() - 0.5) * 90, z: (Math.random() - 0.5) * 90, w: 1.5 + Math.random() * 3, h: 0.25 + Math.random() * 0.4 }))
    group.add(drifts)
    const cold = new THREE.PointLight(0xbcd4ff, 60, 120, 1.2)
    cold.position.set(0, 30, 0)
    lights.push(cold)
    group.add(cold)
    return {
      group,
      lights,
      update: (t, dt) => {
        const wind = 1.2 + Math.sin(t * 0.4) * 0.8
        st.forEach((f, i) => {
          f.y -= f.v * dt
          f.x += (wind + Math.sin(t * 1.3 + f.p) * 0.8) * dt
          f.z += Math.cos(t * 1.1 + f.p) * 0.5 * dt
          if (f.y < 0) {
            f.y = 60 + Math.random() * 10
            f.x = (Math.random() - 0.5) * 160
          }
          if (f.x > 80) f.x -= 160
          q.setFromEuler(e.set(t * f.spin + f.p, t * f.spin * 0.7, f.p))
          m.compose(v.set(f.x, f.y, f.z), q, sc.setScalar(f.s))
          flakes.setMatrixAt(i, m)
        })
        flakes.instanceMatrix.needsUpdate = true
        const k = Math.min(1, t / 4)
        cover.show(k)
        driftAt.forEach((d, i) => {
          m.compose(v.set(d.x, 0, d.z), q.identity(), sc.set(d.w, d.h * k + 0.001, d.w * 0.7))
          drifts.setMatrixAt(i, m)
        })
        drifts.instanceMatrix.needsUpdate = true
      },
    }
  }
  if (kind === 'rain') {
    // Rain as falling streaks, a wet sheen on the street, splashes and lightning
    const count = 3000
    const drops = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 3), new THREE.MeshBasicMaterial({ color: 0xb8cfff, transparent: true, opacity: 0.55, depthWrite: false }), count)
    const st = Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 140, y: Math.random() * 60, z: (Math.random() - 0.5) * 140, v: 22 + Math.random() * 10 }))
    group.add(drops)
    const wet = groundCover(70, 'rgba(70,90,120,1)', 0.45)
    ;(wet.disc.material as THREE.MeshStandardMaterial).roughness = 0.15
    ;(wet.disc.material as THREE.MeshStandardMaterial).metalness = 0.6
    group.add(wet.disc)
    const splash = particles(300, 0xcfe0ff, 0.25, (_i, o) => o.set((Math.random() - 0.5) * 80, 0.05, (Math.random() - 0.5) * 80), (_i, o) => o.set((Math.random() - 0.5) * 1.5, 1.2 + Math.random(), (Math.random() - 0.5) * 1.5), 0.35)
    group.add(splash.points)
    const lightning = new THREE.DirectionalLight(0xdfe8ff, 0)
    lightning.position.set(40, 120, 20)
    lights.push(lightning)
    // A jagged bolt in the sky for the brightest strikes
    const boltPts: THREE.Vector3[] = []
    let bx = 20, bz = -30
    for (let y = 120; y > 0; y -= 8) {
      boltPts.push(new THREE.Vector3(bx, y, bz))
      bx += (Math.random() - 0.5) * 10
      bz += (Math.random() - 0.5) * 6
      boltPts.push(new THREE.Vector3(bx, y - 8, bz))
    }
    const bolt = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(boltPts), new THREE.LineBasicMaterial({ color: 0xeef4ff, transparent: true, opacity: 0 }))
    group.add(lightning, bolt)
    let flash = 0
    return {
      group,
      lights,
      update: (t, dt) => {
        st.forEach((d, i) => {
          d.y -= d.v * dt
          d.x += 3 * dt
          if (d.y < 0) {
            d.y = 50 + Math.random() * 10
            d.x = (Math.random() - 0.5) * 140
          }
          m.compose(v.set(d.x, d.y, d.z), q.setFromEuler(e.set(0, 0, -0.12)), sc.setScalar(1))
          drops.setMatrixAt(i, m)
        })
        drops.instanceMatrix.needsUpdate = true
        wet.show(Math.min(1, t / 2))
        splash.update(dt)
        const strike = strikes && (Math.sin(t * 1.9) > 0.97 || Math.sin(t * 3.7 + 1) > 0.985)
        flash = strike ? 1 : flash * 0.8
        lightning.intensity = flash * 9
        ;(bolt.material as THREE.LineBasicMaterial).opacity = flash > 0.5 ? flash : 0
      },
    }
  }
  // Coins: real little discs that spin as they fall
  const area = 18
  const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.9, 0.14, 20), mat(0xffc94a, { metalness: 0.9, roughness: 0.25, emissive: 0x4a3000 }), 160)
  const states = Array.from({ length: 160 }, () => ({ y: 5 + Math.random() * 30, v: 3 + Math.random() * 4, x: (Math.random() - 0.5) * area, z: (Math.random() - 0.5) * area, s: Math.random() * 6 }))
  group.add(coins)
  // A growing pile of gold where they land
  const pile = new THREE.Mesh(new THREE.ConeGeometry(4, 1.6, 24), mat(0xe8b23a, { metalness: 0.85, roughness: 0.3, emissive: 0x3a2400 }))
  pile.position.y = 0
  group.add(pile)
  return {
    group,
    lights,
    update: (t, dt) => {
      states.forEach((c, i) => {
        c.y -= c.v * dt
        if (c.y < 0.1) c.y = 25 + Math.random() * 10
        q.setFromEuler(e.set(t * c.s, t * 2 + i, 0))
        m.compose(v.set(c.x, c.y, c.z), q, sc.setScalar(1))
        coins.setMatrixAt(i, m)
      })
      coins.instanceMatrix.needsUpdate = true
      const k = Math.min(1, t / 4)
      pile.scale.set(0.3 + k * 0.7, 0.05 + k, 0.3 + k * 0.7)
      pile.position.y = 0.8 * (0.05 + k)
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
    case 'rain': return falling('rain', false)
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
  protest: 10, construction: 8, done: 4, fireworks: 0, snow: 0, rain: 0, lightning: 0, money: 6, flashes: 8,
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

/**
 * Repairs underway, live on the map while you play: a small site at each one (fence, dug-up
 * ground, a crane on the bigger ones, workers, sparks) and a ring on the ground that fills up as
 * the weeks pass. One layer for all of them; it moves only when you are close enough to see it.
 */
export interface WorkSite { id: string; lng: number; lat: number; progress: number; big?: boolean }

export function workSites(map: MapLibreMap, opts: { animate: boolean }) {
  const ID = 'work-sites'
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xbfd2ff, 0x3a2a1a, 1.2))
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.5)
  sun.position.set(30, 60, 40)
  scene.add(sun)
  const camera = new THREE.Camera()
  let renderer: THREE.WebGLRenderer | null = null
  let anchor: MercatorCoordinate | null = null
  let scale = 1
  const sites = new Map<string, { group: THREE.Group; update: (t: number, dt: number) => void; ring: THREE.Mesh; progress: number }>()
  const start = performance.now()
  let last = start
  let lastPaint = 0

  const ring = (progress: number) => {
    const geometry = new THREE.RingGeometry(7.2, 7.9, 48, 1, Math.PI / 2, -Math.max(0.02, progress) * Math.PI * 2)
    geometry.rotateX(-Math.PI / 2)
    return geometry
  }

  const set = (list: WorkSite[]) => {
    if (!anchor && list.length) {
      anchor = MercatorCoordinate.fromLngLat([list[0].lng, list[0].lat])
      scale = anchor.meterInMercatorCoordinateUnits()
    }
    const keep = new Set(list.map((w) => w.id))
    for (const [id, site] of sites) {
      if (keep.has(id)) continue
      scene.remove(site.group)
      sites.delete(id)
    }
    for (const w of list) {
      const spot = openSpot(map, 'construction', [w.lng, w.lat])
      const here = MercatorCoordinate.fromLngLat(spot)
      let site = sites.get(w.id)
      if (!site) {
        const built = construction({ lite: true, crane: w.big ?? true })
        const progressRing = new THREE.Mesh(ring(w.progress), new THREE.MeshBasicMaterial({ color: 0x48e08a, transparent: true, opacity: 0.85, depthWrite: false }))
        progressRing.position.y = 0.08
        const track = new THREE.Mesh(new THREE.RingGeometry(7.2, 7.9, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b1a12, transparent: true, opacity: 0.45, depthWrite: false }))
        track.position.y = 0.07
        built.group.add(track, progressRing)
        built.group.scale.setScalar(1.5)
        site = { group: built.group, update: built.update, ring: progressRing, progress: w.progress }
        sites.set(w.id, site)
        scene.add(built.group)
      } else if (Math.abs(site.progress - w.progress) > 0.001) {
        site.ring.geometry.dispose()
        site.ring.geometry = ring(w.progress)
        site.progress = w.progress
      }
      // Metres east and north of the anchor; three.js y is up, z is south
      site.group.position.set((here.x - anchor!.x) / scale, 0, (here.y - anchor!.y) / scale)
      site.group.rotation.y = (w.id.length * 1.3) % (Math.PI * 2)
    }
    map.triggerRepaint()
  }

  const layer: CustomLayerInterface = {
    id: ID,
    type: 'custom',
    renderingMode: '3d',
    onAdd: (_map, gl) => {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true })
      renderer.autoClear = false
      renderer.outputColorSpace = THREE.SRGBColorSpace
    },
    render: (_gl, args: CustomRenderMethodInput) => {
      if (!renderer || !anchor || !sites.size) return
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const close = map.getZoom() >= 15.2
      if (close && opts.animate) for (const s of sites.values()) s.update((now - start) / 1000, dt)
      const transform = new THREE.Matrix4().makeTranslation(anchor.x, anchor.y, 0).scale(new THREE.Vector3(scale, -scale, scale)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(transform)
      renderer.resetState()
      renderer.render(scene, camera)
      // Keep the sites moving at a calm ~20 frames a second, only when they can be seen up close
      if (close && opts.animate && now - lastPaint > 45) {
        lastPaint = now
        window.setTimeout(() => map.triggerRepaint(), 50)
      }
    },
    onRemove: () => {
      renderer?.dispose()
      renderer = null
    },
  }
  const add = () => {
    if (map.getLayer(ID)) return
    map.addLayer(layer, map.getLayer('road-labels') ? 'road-labels' : undefined)
  }
  add()
  return {
    set,
    remove: () => {
      if (map.getLayer(ID)) map.removeLayer(ID)
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && !mesh.geometry.userData.shared) mesh.geometry.dispose()
      })
    },
    /** After a style change (the layer is gone): put it back */
    restore: add,
  }
}

let nextId = 0

/**
 * Snow lying on the city: the 3D roofs and the foot of every wall turn white, and the streets and
 * yards disappear under a white layer, all building up slowly while it snows and melting after.
 */
const snowState = { level: 0, target: 0, timer: 0, holders: 0 }
function setSnowCover(map: MapLibreMap, level: number) {
  const city = (map.getLayer('city-3d') as unknown as { implementation?: { setSnow?: (k: number) => void } } | undefined)?.implementation
  city?.setSnow?.(level)
  const id = 'snow-ground'
  if (level <= 0.001) {
    if (map.getLayer(id)) map.removeLayer(id)
    return
  }
  if (!map.getLayer(id)) {
    map.addLayer({ id, type: 'background', paint: { 'background-color': '#f2f6fc', 'background-opacity': 0 } }, map.getLayer('city-3d') ? 'city-3d' : undefined)
  }
  map.setPaintProperty(id, 'background-opacity', Math.min(0.78, level * 0.85))
}
/** Moves the snow cover towards its target a little at a time: it settles in ~40 s and melts in ~15 s. */
function driftSnow(map: MapLibreMap) {
  if (snowState.timer) return
  snowState.timer = window.setInterval(() => {
    const up = snowState.target > snowState.level
    snowState.level = up ? Math.min(snowState.target, snowState.level + 0.0125) : Math.max(snowState.target, snowState.level - 0.033)
    try {
      setSnowCover(map, snowState.level)
    } catch {
      // The map was closed.
    }
    if (snowState.level === snowState.target) {
      window.clearInterval(snowState.timer)
      snowState.timer = 0
    }
  }, 500)
}

/**
 * A prop living on the map: at its place among the buildings, part of the city while you play.
 * It grows in, animates (at a calm ~30 frames a second, so the map stays smooth) and shrinks away
 * after `ttl` ms. Weather follows the camera instead and covers whatever you are looking at.
 * Returns a function that removes it at once.
 */
export function liveProp(map: MapLibreMap, kind: PropKind, center: [number, number], opts: { chants?: string[]; ttl?: number; delayMs?: number; id?: string; smooth?: boolean } = {}): () => void {
  const id = opts.id ?? `live-prop-${++nextId}`
  const built = build(kind, opts.chants ?? [])
  const size = SIZE[kind] ?? 1
  const follow = kind === 'snow' || kind === 'rain' || kind === 'lightning'
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xbfd2ff, 0x3a2a1a, 1.1))
  const sun = new THREE.DirectionalLight(0xffe0b0, 1.6)
  sun.position.set(30, 60, 40)
  scene.add(sun, built.group)
  const camera = new THREE.Camera()
  let renderer: THREE.WebGLRenderer | null = null
  const born = performance.now()
  const start = born + (opts.delayMs ?? 0)
  let last = born
  let lastPaint = 0
  const ttl = opts.ttl ?? Infinity
  let origin = MercatorCoordinate.fromLngLat(center, 0)
  let scale = origin.meterInMercatorCoordinateUnits()
  const placed = (o: MercatorCoordinate, s: number) => new THREE.Matrix4()
    .makeTranslation(o.x, o.y, o.z ?? 0)
    .scale(new THREE.Vector3(s, -s, s))
    .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
  let transform = placed(origin, scale)
  let removed = false
  if (kind === 'snow') {
    // The real weather and a frost event can both be snowing: it melts when neither is
    snowState.holders++
    snowState.target = 1
    driftSnow(map)
  }
  const remove = () => {
    if (removed) return
    removed = true
    if (kind === 'snow') {
      snowState.holders = Math.max(0, snowState.holders - 1)
      snowState.target = snowState.holders ? 1 : 0
      driftSnow(map)
    }
    window.clearTimeout(timer)
    if (map.getLayer(id)) map.removeLayer(id)
  }

  const layer: CustomLayerInterface = {
    id,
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
      const age = now - born
      // Grow in over half a second, shrink away over the last second
      const k = Math.min(1, age / 500, Math.max(0, (ttl - age) / 1000))
      if (follow) {
        // Weather is wherever you look, and larger when you look from higher up
        const c = map.getCenter()
        origin = MercatorCoordinate.fromLngLat([c.lng, c.lat], 0)
        scale = origin.meterInMercatorCoordinateUnits() * Math.min(10, Math.max(1, 2 ** (17.6 - map.getZoom())))
        transform = placed(origin, scale)
        built.group.scale.setScalar(Math.max(0.001, k))
      } else {
        built.group.scale.setScalar(Math.max(0.001, k * size))
      }
      built.update(Math.max(0, (now - start) / 1000), dt)
      camera.projectionMatrix = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(transform)
      renderer.resetState()
      renderer.render(scene, camera)
      if (opts.smooth) map.triggerRepaint()
      else if (now - lastPaint > 28) {
        lastPaint = now
        window.setTimeout(() => { if (!removed) map.triggerRepaint() }, 33)
      }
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
  if (map.getLayer(id)) map.removeLayer(id)
  map.addLayer(layer, map.getLayer('road-labels') ? 'road-labels' : undefined)
  const timer = Number.isFinite(ttl) ? window.setTimeout(remove, ttl) : 0
  return remove
}

/** A prop for a film (the camera visits it); gone when the returned function is called. */
export function showProps(map: MapLibreMap, kind: PropKind, center: [number, number], chants: string[] = [], delayMs = 0): () => void {
  return liveProp(map, kind, center, { chants, delayMs, id: LAYER_ID, smooth: true })
}
