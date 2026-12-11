import * as THREE from 'three'

// 3D people for the films, built from simple shapes but with real proportions: a tailored jacket
// with lapels over a shirt and tie, trousers and shoes, a neck, a head with a nose, ears and one of
// several haircuts, and two-part arms and legs with elbows and knees. They breathe, shift their
// weight, look around, gesture, raise a hand or a glass, hold up phones and signs, and march.

const SKINS = [0xe9c3a0, 0xd8a982, 0xf2d2b6, 0xc79270, 0xa8785a]
const JACKETS = [0x1d2433, 0x3a2c2c, 0x2f3d34, 0x33261f, 0x2b3550, 0x4a3f55, 0x5a4636, 0x262a30, 0x6a2a2a]
const SHIRTS = [0xf2efe8, 0xdfe8f2, 0xf2e8de]
const TIES = [0x8c2a22, 0x1f3a6a, 0x2f5a3a, 0x5a3a6a, 0x222222]
const HAIR = [0x2a1f18, 0x5a4030, 0x101010, 0x8a6a40, 0xb8b8b8, 0x6a3a20]

/** A jacket profile turned around its axis: hips, a waist, a chest and shoulders. */
function jacketGeometry() {
  const pts = [
    [0.0, 0.0], [0.2, 0.0], [0.21, 0.08], [0.19, 0.22], [0.21, 0.38], [0.25, 0.52], [0.27, 0.6], [0.2, 0.66], [0.07, 0.69], [0.0, 0.69],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const g = new THREE.LatheGeometry(pts, 16)
  g.scale(1, 1, 0.62)
  return g
}

const geo = {
  jacket: jacketGeometry(),
  pelvis: new THREE.CapsuleGeometry(0.17, 0.12, 4, 12),
  neck: new THREE.CylinderGeometry(0.055, 0.065, 0.12, 10),
  head: new THREE.SphereGeometry(0.115, 18, 14),
  nose: new THREE.ConeGeometry(0.022, 0.06, 8),
  ear: new THREE.SphereGeometry(0.025, 8, 6),
  eye: new THREE.SphereGeometry(0.011, 6, 4),
  hairCap: new THREE.SphereGeometry(0.123, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
  hairLong: new THREE.CapsuleGeometry(0.1, 0.16, 4, 10),
  hairBun: new THREE.SphereGeometry(0.06, 10, 8),
  upperArm: new THREE.CapsuleGeometry(0.052, 0.22, 4, 10),
  forearm: new THREE.CapsuleGeometry(0.045, 0.2, 4, 10),
  hand: new THREE.BoxGeometry(0.06, 0.09, 0.035),
  upperLeg: new THREE.CapsuleGeometry(0.075, 0.3, 4, 10),
  lowerLeg: new THREE.CapsuleGeometry(0.06, 0.3, 4, 10),
  shoe: new THREE.BoxGeometry(0.1, 0.06, 0.24),
  shirt: new THREE.PlaneGeometry(0.13, 0.24),
  tie: new THREE.BoxGeometry(0.035, 0.2, 0.01),
  lapel: new THREE.BoxGeometry(0.05, 0.22, 0.012),
}
// Shared by every person: the rooms must not free them when a film ends.
for (const g of Object.values(geo)) g.userData.shared = true

const cache = new Map<string, THREE.MeshStandardMaterial>()
export function mat(color: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  const key = `${color}|${Object.entries(extra).map(([k, val]) => `${k}=${String(val)}`).sort().join(',')}`
  let m = cache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.04, ...extra })
    cache.set(key, m)
  }
  return m
}

export type Pose = 'idle' | 'gesture' | 'hand' | 'glass' | 'phone' | 'sign' | 'fist' | 'write' | 'march'

export interface Person {
  root: THREE.Group
  update: (t: number) => void
}

function part(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(g, m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}

/** One person, about 1.75 m tall, standing (or sitting) at the origin and facing +z. */
export function makePerson(seed: number, pose: Pose = 'idle', opts: { seated?: boolean; sign?: THREE.Object3D } = {}): Person {
  const r = (n: number) => Math.abs((Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1)
  const pick = <T,>(list: T[], n: number) => list[Math.floor(r(n) * list.length)]
  const skin = mat(pick(SKINS, 1), { roughness: 0.55 })
  const jacketColor = pick(JACKETS, 2)
  const jacket = mat(jacketColor, { roughness: 0.82 })
  const lapelMat = mat(jacketColor, { roughness: 0.4 })
  const shirt = mat(pick(SHIRTS, 3), { roughness: 0.6 })
  const tie = mat(pick(TIES, 4), { roughness: 0.45 })
  const trousers = mat(0x1a1c22, { roughness: 0.85 })
  const shoes = mat(0x0e0c0b, { roughness: 0.3, metalness: 0.1 })
  const hairColor = mat(pick(HAIR, 5), { roughness: 0.9 })
  const eyes = mat(0x16110e, { roughness: 0.2 })
  const style = Math.floor(r(6) * 4)
  const scale = 0.95 + r(7) * 0.1

  const root = new THREE.Group()
  const hips = new THREE.Group()
  hips.position.y = opts.seated ? 0.48 : 0.92
  root.add(hips)
  const pelvis = part(geo.pelvis, trousers, 0, 0.02, 0)
  pelvis.rotation.z = Math.PI / 2
  hips.add(pelvis)

  // Torso: jacket, shirt, tie, lapels
  const torso = new THREE.Group()
  torso.position.y = 0.05
  hips.add(torso)
  torso.add(part(geo.jacket, jacket))
  const front = 0.165
  torso.add(part(geo.shirt, shirt, 0, 0.52, front))
  torso.add(part(geo.tie, tie, 0, 0.5, front + 0.008))
  for (const side of [-1, 1]) {
    const lapel = part(geo.lapel, lapelMat, side * 0.06, 0.52, front + 0.004)
    lapel.rotation.z = side * 0.32
    torso.add(lapel)
  }

  // Neck and head
  torso.add(part(geo.neck, skin, 0, 0.73, 0))
  const head = new THREE.Group()
  head.position.y = 0.88
  torso.add(head)
  const skull = part(geo.head, skin)
  skull.scale.set(0.92, 1.1, 0.98)
  head.add(skull)
  const nose = part(geo.nose, skin, 0, -0.01, 0.112)
  nose.rotation.x = Math.PI / 2
  head.add(nose)
  for (const side of [-1, 1]) {
    head.add(part(geo.ear, skin, side * 0.105, 0, 0))
    head.add(part(geo.eye, eyes, side * 0.038, 0.025, 0.1))
  }
  if (style !== 3) {
    const cap = part(geo.hairCap, hairColor, 0, 0.022, -0.006)
    cap.rotation.x = -0.18
    head.add(cap)
  }
  if (style === 1) {
    const long = part(geo.hairLong, hairColor, 0, -0.08, -0.07)
    long.scale.set(1.05, 1, 0.6)
    head.add(long)
  }
  if (style === 2) head.add(part(geo.hairBun, hairColor, 0, 0.08, -0.1))
  if (style === 3) {
    for (const side of [-1, 1]) {
      const tuft = part(geo.ear, hairColor, side * 0.1, 0.03, -0.03)
      tuft.scale.set(1.2, 1.6, 2)
      head.add(tuft)
    }
  }

  // Arms: shoulder → upper arm → elbow → forearm → hand
  const arm = (side: 1 | -1) => {
    const shoulder = new THREE.Group()
    shoulder.position.set(0.255 * side, 0.6, 0)
    shoulder.add(part(geo.upperArm, jacket, 0, -0.15, 0))
    const elbow = new THREE.Group()
    elbow.position.y = -0.3
    shoulder.add(elbow)
    elbow.add(part(geo.forearm, jacket, 0, -0.13, 0))
    const hand = part(geo.hand, skin, 0, -0.3, 0)
    elbow.add(hand)
    torso.add(shoulder)
    return { shoulder, elbow, hand }
  }
  const left = arm(-1)
  const right = arm(1)

  // Legs: hip → upper leg → knee → lower leg → shoe
  const leg = (side: 1 | -1) => {
    const hip = new THREE.Group()
    hip.position.set(0.095 * side, 0, 0)
    hip.add(part(geo.upperLeg, trousers, 0, -0.2, 0))
    const knee = new THREE.Group()
    knee.position.y = -0.43
    hip.add(knee)
    knee.add(part(geo.lowerLeg, trousers, 0, -0.2, 0))
    knee.add(part(geo.shoe, shoes, 0, -0.45, 0.05))
    hips.add(hip)
    if (opts.seated) {
      hip.rotation.x = -Math.PI / 2
      knee.rotation.x = Math.PI / 2
    }
    return { hip, knee }
  }
  const legL = leg(-1)
  const legR = leg(1)

  // Props
  if (pose === 'glass') {
    right.hand.add(part(new THREE.CylinderGeometry(0.03, 0.022, 0.11, 12), mat(0xfff0c8, { transparent: true, opacity: 0.75, emissive: 0x663311, roughness: 0.1 }), 0, -0.08, 0.04))
  }
  if (pose === 'phone') {
    right.hand.add(part(new THREE.BoxGeometry(0.075, 0.14, 0.012), mat(0x0d0f14, { emissive: 0x2a5a78, roughness: 0.2 }), 0, -0.06, 0.03))
  }
  if (pose === 'write') right.hand.add(part(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 6), mat(0x111111), 0, -0.05, 0.03))
  const sign = pose === 'sign' ? opts.sign ?? null : null
  if (sign) {
    sign.position.set(0.26, 0.78, 0.08)
    torso.add(sign)
  }

  root.scale.setScalar(scale)
  const phase = r(8) * Math.PI * 2
  const speed = 0.8 + r(9) * 0.4
  const look = (r(10) - 0.5) * 0.6

  const set = (a: { shoulder: THREE.Group; elbow: THREE.Group }, sx: number, sz: number, ex: number) => {
    a.shoulder.rotation.set(sx, 0, sz)
    a.elbow.rotation.set(ex, 0, 0)
  }

  const update = (t: number) => {
    const s = t * speed + phase
    // Breathing, a slow weight shift and a glance around
    torso.scale.set(1, 1 + Math.sin(s * 1.5) * 0.01, 1 + Math.sin(s * 1.5) * 0.015)
    torso.rotation.z = Math.sin(s * 0.35) * 0.025
    head.rotation.y = look + Math.sin(s * 0.42) * 0.3
    head.rotation.x = Math.sin(s * 0.3) * 0.06
    if (opts.seated) {
      set(left, -0.45, -0.1, -0.7)
      set(right, -0.45, 0.1, -0.7)
    } else {
      set(left, 0.05, -0.08, -0.12)
      set(right, 0.05, 0.08, -0.12)
    }
    switch (pose) {
      case 'gesture':
        set(right, -0.55 + Math.sin(s * 2.1) * 0.25, 0.25 + Math.sin(s * 1.3) * 0.12, -1.0 + Math.sin(s * 2.6) * 0.25)
        set(left, -0.35 + Math.sin(s * 1.6 + 1) * 0.15, -0.15, -0.8)
        break
      case 'hand': {
        const up = Math.max(0, Math.sin(s * 0.9))
        set(right, -0.45 - up * 2.4, 0.12, -0.7 + up * 0.55)
        break
      }
      case 'glass': {
        const toast = Math.max(0, Math.sin(s * 0.8))
        set(right, -0.7 - toast * 1.3, 0.2, -1.2 + toast * 0.4)
        break
      }
      case 'phone':
        set(right, -1.5 + Math.sin(s * 0.6) * 0.06, 0.1, -0.5)
        break
      case 'sign':
        set(right, -2.85 + Math.sin(s * 3) * 0.06, 0.15, -0.1)
        if (sign) {
          sign.rotation.z = Math.sin(s * 1.5) * 0.1
          sign.position.y = 0.78 + Math.sin(s * 3) * 0.03
        }
        break
      case 'fist':
        set(right, -2.7 - Math.abs(Math.sin(s * 3.2)) * 0.35, 0.1, -0.4)
        break
      case 'write':
        set(right, -0.9 + Math.sin(s * 6) * 0.03, 0.12, -1.0 + Math.sin(s * 5) * 0.05)
        head.rotation.x = 0.35
        break
    }
    if (pose === 'march' || pose === 'sign' || pose === 'fist') {
      const step = Math.sin(s * 5)
      legL.hip.rotation.x = step * 0.4
      legR.hip.rotation.x = -step * 0.4
      legL.knee.rotation.x = Math.max(0, -step) * 0.5
      legR.knee.rotation.x = Math.max(0, step) * 0.5
      hips.position.y = 0.92 + Math.abs(step) * 0.035
      left.shoulder.rotation.x = -step * 0.45
      if (pose === 'march') right.shoulder.rotation.x = step * 0.45
    }
  }
  update(0)
  return { root, update }
}

/** A protest sign on a stick, with a short slogan painted on a canvas. */
export function makeSign(text: string, color = '#ffffff') {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const g = canvas.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, 256, 128)
  g.strokeStyle = '#222'
  g.lineWidth = 6
  g.strokeRect(3, 3, 250, 122)
  g.fillStyle = '#c0392b'
  g.font = 'bold 34px Jost, Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text.toUpperCase(), 128, 64, 236)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const sign = new THREE.Group()
  const face = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 })
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.32, 0.02), [mat(0xeeeeee), mat(0xeeeeee), mat(0xeeeeee), mat(0xeeeeee), face, mat(0xeeeeee)])
  board.position.y = 0.55
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), mat(0x6b4a2a))
  stick.position.y = 0.2
  sign.add(board, stick)
  return sign
}
