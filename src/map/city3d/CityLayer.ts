import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import type { BuildingChunk, MeshData } from './city.worker'
import { graphicsSettings } from '../graphics'
import { takeCityPreparation, type CityPreparation } from './prepareCity'
import { KINDS, type Kind } from './styles'
import { drawTextures, type TextureImages } from './textures'
import { VisibleTreeBatches } from './treeBatches'
import { boxInFrustum, clipPlanes, collectDrawRanges, rayIntersectsBox } from './visibility'

// The 3D city drawn straight with WebGL inside the map: real building outlines from OpenStreetMap,
// textured walls whose windows match each building's floors, hipped tile roofs, flat roofs and trees.
// Positions are meters from the city centre, so nothing shakes or shifts when zoomed in close.

export interface CityBuildingInfo {
  index: number
  id: number
  kind: Kind
  levels: number
  /** Top of the walls and the highest point (roof ridge), meters */
  top: number
  ridge: number
  base: number
  areaM2: number
  center: { lat: number; lon: number }
  /** Outer outline as [lon, lat] points, closed */
  ring: [number, number][]
}

/** How buildings look in each info view: real, coloured by height, or quiet so the data stands out. */
export type CityMode = 'real' | 'height' | 'muted'

const COMMON = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uSky;
uniform vec3 uBounce;
uniform vec3 uCamera;
uniform float uMode;
uniform float uHover;
uniform float uSelected;
uniform float uNight;
uniform float uSnow;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 heightRamp(float h) {
  vec3 c = mix(vec3(0.082, 0.337, 0.788), vec3(0.118, 0.608, 0.863), smoothstep(3.0, 8.0, h));
  c = mix(c, vec3(0.247, 0.816, 0.831), smoothstep(8.0, 14.0, h));
  c = mix(c, vec3(1.0, 0.71, 0.278), smoothstep(14.0, 20.0, h));
  c = mix(c, vec3(1.0, 0.478, 0.102), smoothstep(20.0, 32.0, h));
  return mix(c, vec3(1.0, 0.302, 0.102), smoothstep(32.0, 50.0, h));
}
vec3 dataColor(float top, float luma) {
  vec3 base = uMode < 1.5 ? heightRamp(top) : mix(vec3(0.20, 0.26, 0.34), vec3(0.30, 0.37, 0.46), clamp((top - 3.0) / 27.0, 0.0, 1.0));
  return base * (0.82 + 0.3 * luma);
}
vec3 shadeLight(vec3 albedo, vec3 n, float ao) {
  float diff = max(dot(n, uSun), 0.0);
  vec3 ambient = mix(uBounce, uSky, 0.5 + 0.5 * n.z);
  return albedo * (ambient + uSunColor * diff) * ao;
}
vec3 marks(vec3 c, float bid) {
  if (abs(bid - uSelected) < 0.5) return mix(c, vec3(1.0, 0.79, 0.3), 0.55) + vec3(0.07, 0.05, 0.0);
  if (abs(bid - uHover) < 0.5) return mix(c, vec3(0.66, 0.8, 0.98), 0.38);
  return c;
}
`

const WALL_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aUG;
layout(location = 4) in float aBid;
layout(location = 5) in float aTop;
layout(location = 6) in vec4 aTint;
layout(location = 7) in uvec4 aStyle;
uniform mat4 uMatrix;
out vec3 vPos;
out vec2 vNormal;
out vec3 vUV;
out vec3 vTint;
out float vBid;
out float vTop;
flat out uvec4 vStyle;
void main() {
  vPos = aPos;
  vNormal = aNormal;
  vUV = vec3(aUV, aUG);
  vTint = aTint.rgb;
  vBid = aBid;
  vTop = aTop;
  vStyle = aStyle;
  gl_Position = uMatrix * vec4(aPos, 1.0);
}`

const WALL_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
${COMMON}
in vec3 vPos;
in vec2 vNormal;
in vec3 vUV;
in vec3 vTint;
in float vBid;
in float vTop;
flat in uvec4 vStyle;
out vec4 outColor;
void main() {
  vec3 n = vec3(normalize(vNormal), 0.0);
  float levels = float(vStyle.z);
  bool plain = (vStyle.w & 1u) == 1u;
  bool ground = vUV.y < 1.0;
  float u = ground ? vUV.z : vUV.x;
  vec4 tex = texture(uTex, vec3(u * 0.25, -vUV.y * 0.5, float(ground ? vStyle.y : vStyle.x)));
  float above = vUV.y - levels;
  if (plain || above > 0.0) {
    // Blank walls, attics and parapets: plaster only, with a cornice line where the roof starts.
    float grain = vnoise(vPos.xy * 3.1 + vPos.z * 2.3) - 0.5;
    tex = vec4(vec3(0.85 + 0.05 * grain), 1.0);
    if (above > 0.0 && above < 0.09) tex.rgb *= 0.78;
    if (plain && ground && vUV.y < 0.12) tex.rgb *= 0.82;
  }
  float wallW = smoothstep(0.6, 1.0, tex.a);
  float glassW = 1.0 - smoothstep(0.05, 0.35, tex.a);
  vec3 albedo = mix(tex.rgb, tex.rgb * vTint * 1.18, wallW);
  // Every window is a little different (curtains, lights off, blinds).
  vec2 cell = floor(vec2(u, vUV.y));
  float h = hash12(cell + vec2(vBid * 1.37, vBid * 0.71));
  albedo *= mix(1.0, 0.78 + 0.44 * h, glassW);
  // Grime collects near the ground.
  float ao = mix(0.58, 1.0, smoothstep(0.0, 3.2, vPos.z));
  // Snow piles along the foot of the walls and on the cornices as it builds up
  float drift = (1.0 - smoothstep(0.0, 0.35 + uSnow * 0.5, vPos.z)) + step(0.0, above) * step(above, 0.09);
  albedo = mix(albedo, vec3(0.93, 0.95, 0.99), clamp(drift, 0.0, 1.0) * uSnow * 0.85);
  if (uMode > 0.5) {
    vec3 data = dataColor(vTop, dot(tex.rgb, vec3(0.3, 0.59, 0.11)));
    // The muted Issues view keeps a fifth of the real brick and plaster, and half the windows, so blocks read apart.
    if (uMode > 1.5) {
      albedo = mix(data, albedo, 0.22);
      glassW *= 0.5;
    } else {
      albedo = data;
      glassW = 0.0;
    }
  }
  vec3 col = shadeLight(albedo, n, ao);
  vec3 view = normalize(uCamera - vPos);
  float fres = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
  col += glassW * (0.08 + fres * 0.42) * vec3(0.55, 0.64, 0.74) * (1.0 - uNight * 0.68);
  float on = step(hash12(cell * 1.73 + vec2(vBid * 0.37, 4.1)), ground ? 0.55 : 0.42) * glassW;
  vec3 emission = mix(vec3(1.0, 0.64, 0.30), vec3(1.0, 0.88, 0.69), h) * (0.72 + 0.28 * h);
  col = mix(col, emission, on * uNight * 0.94);
  outColor = vec4(marks(col, vBid), 1.0);
}`

const ROOF_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in float aBid;
layout(location = 4) in float aTop;
layout(location = 5) in vec4 aTint;
uniform mat4 uMatrix;
out vec3 vPos;
out vec3 vNormal;
out vec2 vUV;
out vec4 vTint;
out float vBid;
out float vTop;
void main() {
  vPos = aPos;
  vNormal = aNormal;
  vUV = aUV;
  vTint = aTint;
  vBid = aBid;
  vTop = aTop;
  gl_Position = uMatrix * vec4(aPos, 1.0);
}`

const ROOF_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uTex;
${COMMON}
in vec3 vPos;
in vec3 vNormal;
in vec2 vUV;
in vec4 vTint;
in float vBid;
in float vTop;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec4 tex = texture(uTex, vec3(vUV, floor(vTint.a * 255.0 + 0.5)));
  float big = vnoise(vPos.xy / 7.0) * 0.6 + vnoise(vPos.xy / 1.9) * 0.4;
  vec3 albedo = tex.rgb * vTint.rgb * (255.0 / 160.0) * (0.86 + 0.26 * big);
  // Snow settles on the roofs layer by layer: first in patches, then a full white cover,
  // thinnest on steep slopes.
  float upward = smoothstep(0.25, 0.75, n.z);
  float patches = vnoise(vPos.xy / 3.3) * 0.55 + vnoise(vPos.xy / 0.9) * 0.45;
  float cover = smoothstep(patches * 0.75, patches * 0.75 + 0.22, uSnow * 1.25) * upward;
  albedo = mix(albedo, vec3(0.94, 0.96, 1.0) * (0.93 + 0.07 * big), cover);
  if (uMode > 0.5) {
    vec3 data = dataColor(vTop, dot(tex.rgb, vec3(0.3, 0.59, 0.11))) * 1.18;
    albedo = uMode > 1.5 ? mix(data, albedo, 0.22) : data;
  }
  outColor = vec4(marks(shadeLight(albedo, n, 1.0), vBid), 1.0);
}`

const TREE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aPart;
layout(location = 3) in vec4 aInst;
uniform mat4 uMatrix;
uniform float uConifer;
out vec3 vPos;
out vec3 vNormal;
out float vPart;
out float vSeed;
out float vRel;
void main() {
  float seed = fract(sin(dot(aInst.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float r = aInst.z, h = aInst.w;
  vec3 p;
  if (aPart < 0.5) {
    float th = uConifer > 0.5 ? h * 0.3 : max(1.4, h - r * 1.5);
    p = vec3(aPos.xy * max(0.13, r * 0.07), aPos.z * th);
    vRel = aPos.z;
  } else if (uConifer > 0.5) {
    float cb = h * 0.2;
    p = vec3(aPos.xy * r, cb + aPos.z * (h - cb));
    vRel = aPos.z;
  } else {
    float cz = h - r * 0.92;
    p = vec3(aPos.xy * r, cz + aPos.z * r * 0.92);
    vRel = aPos.z * 0.5 + 0.5;
  }
  float a = seed * 6.2831;
  mat2 rot = mat2(cos(a), sin(a), -sin(a), cos(a));
  p.xy = rot * p.xy;
  vec3 world = vec3(aInst.xy + p.xy, p.z);
  vPos = world;
  vNormal = vec3(rot * aNormal.xy, aNormal.z);
  vPart = aPart;
  vSeed = seed;
  gl_Position = uMatrix * vec4(world, 1.0);
}`

const TREE_FS = /* glsl */ `#version 300 es
precision highp float;
${COMMON}
uniform float uConifer;
in vec3 vPos;
in vec3 vNormal;
in float vPart;
in float vSeed;
in float vRel;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 albedo;
  float ao = 1.0;
  if (vPart < 0.5) {
    albedo = vec3(0.34, 0.27, 0.2);
    ao = 0.7;
  } else {
    float leaves = vnoise(vPos.xy * 1.6 + vPos.z * 1.9) * 0.6 + vnoise(vPos.xy * 4.3 - vPos.z * 3.7) * 0.4;
    if (uConifer > 0.5) albedo = mix(vec3(0.1, 0.2, 0.13), vec3(0.16, 0.27, 0.17), vSeed);
    else albedo = mix(mix(vec3(0.2, 0.31, 0.12), vec3(0.32, 0.41, 0.15), vSeed), vec3(0.26, 0.33, 0.13), step(0.85, vSeed));
    albedo *= 0.72 + 0.5 * leaves;
    ao = mix(0.55, 1.08, vRel);
    n = normalize(n + (vec3(leaves, vnoise(vPos.yz * 3.0), 0.0) - 0.4) * 0.5);
  }
  vec3 col = shadeLight(albedo, n, ao);
  if (uMode > 0.5) col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) * 0.55, 0.75);
  outColor = vec4(col, 1.0);
}`

// ---------- Tree base shapes ----------

/** A lumpy sphere for broadleaf crowns (positions, normals, part). */
function crownMesh(subdivisions: number) {
  const t = (1 + Math.sqrt(5)) / 2
  let verts: number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
  verts = verts.map((v) => { const l = Math.hypot(...v); return v.map((c) => c / l) })
  for (let s = 0; s < subdivisions; s++) {
    const cache = new Map<string, number>()
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`
      let i = cache.get(key)
      if (i === undefined) {
        const m = verts[a].map((c, k) => (c + verts[b][k]) / 2)
        const l = Math.hypot(...m)
        verts.push(m.map((c) => c / l))
        i = verts.length - 1
        cache.set(key, i)
      }
      return i
    }
    faces = faces.flatMap(([a, b, c]) => {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a)
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]
    })
  }
  // Lumps, so crowns are not perfect balls.
  const lump = verts.map((v, i) => 0.86 + 0.24 * Math.abs(Math.sin(i * 12.9898 + v[0] * 7.1) * 0.5 + Math.sin(v[1] * 5.3 + v[2] * 3.7) * 0.5))
  const data: number[] = []
  const index: number[] = []
  verts.forEach((v, i) => data.push(v[0] * lump[i], v[1] * lump[i], v[2] * lump[i], v[0], v[1], v[2], 1))
  for (const f of faces) index.push(...f)
  return withTrunk(data, index)
}

/** Two stacked cones for conifers. */
function coneMesh(sides: number) {
  const data: number[] = []
  const index: number[] = []
  const tiers = [[0, 1, 0.55], [0.38, 0.72, 1]] // [z bottom, radius bottom, z top]
  for (const [z0, r0, z1] of tiers) {
    const first = data.length / 7
    const slope = r0 / (z1 - z0)
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2
      const nx = Math.cos(a), ny = Math.sin(a)
      const nl = Math.hypot(1, slope * 0.35)
      data.push(nx * r0, ny * r0, z0, nx / nl, ny / nl, (slope * 0.35) / nl, 1)
    }
    data.push(0, 0, z1, 0, 0, 1, 1)
    const apex = first + sides
    for (let i = 0; i < sides; i++) index.push(first + i, first + ((i + 1) % sides), apex)
  }
  return withTrunk(data, index)
}

function withTrunk(data: number[], index: number[]) {
  const first = data.length / 7
  const sides = 5
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2
    const x = Math.cos(a), y = Math.sin(a)
    data.push(x, y, 0, x, y, 0, 0, x * 0.7, y * 0.7, 1, x, y, 0, 0)
  }
  for (let i = 0; i < sides; i++) {
    const a = first + i * 2, b = first + ((i + 1) % sides) * 2
    index.push(a, b, b + 1, a, b + 1, a + 1)
  }
  return { data: new Float32Array(data), index: new Uint16Array(index) }
}

// ---------- Matrix helpers (column-major, double precision) ----------

function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  const out = new Float64Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
    }
  }
  return out
}

function invert(m: ArrayLike<number>) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = Array.from(m)
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
  if (!det) return null
  const d = 1 / det
  return new Float64Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d,
  ])
}

function transform(m: ArrayLike<number>, x: number, y: number, z: number, w: number) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ]
}

// ---------- The layer ----------

interface Program {
  program: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation | null>
  projectionRevision: number
  styleRevision: number
}

interface GpuMesh {
  vao: WebGLVertexArrayObject
  count: number
  buffers: WebGLBuffer[]
}

type UploadData = Pick<MeshData, 'wallFloats' | 'wallBytes' | 'wallIndex' | 'roofFloats' | 'roofBytes' | 'roofIndex'>
type CityInfo = Omit<MeshData, keyof UploadData | 'trees' | 'treeChunks' | 'conifersFrom'>

interface DrawRanges {
  counts: Int32Array
  offsets: Int32Array
  length: number
}

export class CityLayer implements CustomLayerInterface {
  readonly id = 'city-3d'
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private mesh: CityInfo | null = null
  private uploadData: UploadData | null = null
  private images: TextureImages | null = null
  private uploaded = false
  /** The GPU upload is split over a few frames (facades, roofs, walls, the rest) so none of them stalls. */
  private uploadStep = 0
  private walls: GpuMesh | null = null
  private roofs: GpuMesh | null = null
  private treeShapes: { near: GpuMesh; far: GpuMesh; conifer: GpuMesh } | null = null
  private treeBuffer: WebGLBuffer | null = null
  private treeBatches: VisibleTreeBatches | null = null
  private facadeTex: WebGLTexture | null = null
  private roofTex: WebGLTexture | null = null
  private programs: { wall: Program; roof: Program; tree: Program } | null = null
  private preparation: CityPreparation | null = null
  private inverseMatrix: Float64Array | null = null
  private readonly frustum = new Float64Array(24)
  private readonly visibleBuildings: BuildingChunk[] = []
  private readonly lastProjection = new Float64Array(16).fill(NaN)
  private readonly localMatrix = new Float32Array(16)
  private projectionRevision = 0
  private styleRevision = 0
  private wallRanges: DrawRanges | null = null
  private roofRanges: DrawRanges | null = null
  private multiDraw: WEBGL_multi_draw | null = null
  private treeVisibilityDirty = true
  private camera = [0, 0, 1000]
  private origin = MercatorCoordinate.fromLngLat([0, 0])
  private scale = 1
  private mode = 0
  private night = 0
  private snow = 0
  /** Direction towards the sun (x east, y north, z up) and how golden its light is, 0–1 */
  private sun: [number, number, number] = [-0.24, -0.62, 0.75]
  private golden = 0
  private hover = -1
  private selected = -1
  private showTrees = true
  private idIndex = new Map<number, number>()
  private readonly onReady: () => void
  private readonly onError: () => void

  constructor(onReady: () => void, onError: () => void) {
    this.onReady = onReady
    this.onError = onError
    this.prepare()
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map

    this.programs = {
      wall: this.compile(gl, WALL_VS, WALL_FS),
      roof: this.compile(gl, ROOF_VS, ROOF_FS),
      tree: this.compile(gl, TREE_VS, TREE_FS),
    }
    if (this.mesh) this.showPreparedCity()
  }

  private prepare() {
    const preparation = takeCityPreparation()
    this.preparation = preparation
    const fail = (error: unknown) => {
      if (this.preparation !== preparation) return
      this.preparation = null
      if (import.meta.env.DEV) console.error(error)
      this.onError()
    }
    void preparation.ready.then((data) => {
      if (this.preparation !== preparation || !data) return
      try {
        this.images = data.images ?? drawTextures(data.textureScale)
      } catch (error) {
        fail(error)
        return
      }
      this.preparation = null
      const { wallFloats, wallBytes, wallIndex, roofFloats, roofBytes, roofIndex, trees, treeChunks, conifersFrom, ...info } = data.mesh
      this.uploadData = { wallFloats, wallBytes, wallIndex, roofFloats, roofBytes, roofIndex }
      this.treeBatches = new VisibleTreeBatches(trees, treeChunks, conifersFrom)
      this.mesh = info
      this.origin = MercatorCoordinate.fromLngLat(info.origin)
      this.scale = this.origin.meterInMercatorCoordinateUnits()
      info.ids.forEach((id, i) => this.idIndex.set(id, i))
      if (this.map) this.showPreparedCity()
    }, fail)
  }

  private showPreparedCity() {
    // onReady (which starts the camera's tilt into 3D) waits until the upload has finished.
    if (this.uploaded) this.onReady()
    this.map?.triggerRepaint()
  }

  cancelPreparation() {
    this.preparation?.cancel()
    this.preparation = null
  }

  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.cancelPreparation()
    const meshes = [this.walls, this.roofs, this.treeShapes?.near, this.treeShapes?.far, this.treeShapes?.conifer]
    for (const m of meshes) {
      if (!m) continue
      gl.deleteVertexArray(m.vao)
      m.buffers.forEach((b) => gl.deleteBuffer(b))
    }
    if (this.treeBuffer) gl.deleteBuffer(this.treeBuffer)
    if (this.facadeTex) gl.deleteTexture(this.facadeTex)
    if (this.roofTex) gl.deleteTexture(this.roofTex)
    if (this.programs) Object.values(this.programs).forEach((p) => gl.deleteProgram(p.program))
    this.map = null
  }

  /** Buildings look real in the overview, coloured by height in the buildings view, and quiet in the other views. */
  setMode(mode: CityMode) {
    const next = mode === 'real' ? 0 : mode === 'height' ? 1 : 2
    if (this.mode === next) return
    this.mode = next
    this.showTrees = mode === 'real'
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  /** Light the city from the real sun: compass azimuth and altitude in degrees. */
  setSun(azimuth: number, altitude: number) {
    // Below the horizon keep a high light from the south-west, so night shapes still read.
    const alt = altitude < 2 ? 50 : Math.max(8, altitude)
    const az = altitude < 2 ? 200 : azimuth
    const r = Math.PI / 180
    const sun: [number, number, number] = [Math.sin(az * r) * Math.cos(alt * r), Math.cos(az * r) * Math.cos(alt * r), Math.sin(alt * r)]
    const golden = altitude < 2 ? 0 : Math.min(1, Math.max(0, (16 - altitude) / 14))
    if (sun.every((v, i) => Math.abs(v - this.sun[i]) < 1e-3) && Math.abs(golden - this.golden) < 1e-3) return
    this.sun = sun
    this.golden = golden
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  /** How much snow lies on the roofs and at the walls, 0 (none) to 1 (a full white cover). */
  setSnow(snow: number) {
    const next = Math.round(Math.max(0, Math.min(1, snow)) * 200) / 200
    if (next === this.snow) return
    this.snow = next
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  setNight(night: number) {
    if (night === this.night) return
    this.night = night
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  setHover(index: number) {
    const renderId = this.mesh?.renderIds[index] ?? -1
    if (renderId === this.hover) return
    this.hover = renderId
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  setSelected(id: number | null) {
    const index = id == null ? -1 : (this.idIndex.get(id) ?? -1)
    const renderId = this.mesh?.renderIds[index] ?? -1
    if (renderId === this.selected) return
    this.selected = renderId
    this.styleRevision++
    this.map?.triggerRepaint()
  }

  indexOf(id: string | number) {
    return this.idIndex.get(Number(id))
  }

  get loaded() {
    return this.mesh != null
  }

  private compile(gl: WebGL2RenderingContext, vs: string, fs: string): Program {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error')
      return s
    }
    const program = gl.createProgram()!
    const v = shader(gl.VERTEX_SHADER, vs), f = shader(gl.FRAGMENT_SHADER, fs)
    gl.attachShader(program, v)
    gl.attachShader(program, f)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error')
    gl.deleteShader(v)
    gl.deleteShader(f)
    const uniforms: Record<string, WebGLUniformLocation | null> = {}
    const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(program, i)
      if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name)
    }
    return { program, uniforms, projectionRevision: -1, styleRevision: -1 }
  }

  /** One step of the GPU upload per frame; true once everything is on the GPU. */
  private upload(gl: WebGL2RenderingContext) {
    const step = this.uploadStep++
    const mesh = this.uploadData!
    const buffer = (target: number, data: ArrayBufferView) => {
      const b = gl.createBuffer()!
      gl.bindBuffer(target, b)
      gl.bufferData(target, data, gl.STATIC_DRAW)
      return b
    }
    if (step === 0) {
      this.multiDraw = gl.getExtension('WEBGL_multi_draw')
      const { facades, facadeSize } = this.images!
      this.facadeTex = this.uploadTextureArray(gl, facades, facadeSize[0], facadeSize[1])
      return false
    }
    if (step === 1) {
      const { roofs, roofSize } = this.images!
      this.roofTex = this.uploadTextureArray(gl, roofs, roofSize, roofSize)
      this.images = null
      return false
    }
    if (step === 2) {
      this.uploadWalls(gl, mesh, buffer)
      return false
    }
    this.uploadRest(gl, mesh, buffer)
    return true
  }

  /** One texture array with mipmaps, filled layer by layer straight from the painted images. */
  private uploadTextureArray(gl: WebGL2RenderingContext, layers: Uint8Array[], w: number, h: number) {
    // MapLibre may have left these on for its own images.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h, layers.length)
    layers.forEach((data, layer) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, data))
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT)
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    if (aniso) {
      const most = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(graphicsSettings().anisotropy, most))
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null)
    return tex
  }

  private uploadWalls(gl: WebGL2RenderingContext, mesh: UploadData, buffer: (target: number, data: ArrayBufferView) => WebGLBuffer) {
    {
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      const f = buffer(gl.ARRAY_BUFFER, mesh.wallFloats)
      const S = 40
      const float = (loc: number, size: number, offset: number) => {
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, offset)
      }
      float(0, 3, 0); float(1, 2, 12); float(2, 2, 20); float(3, 1, 28); float(4, 1, 32); float(5, 1, 36)
      const b = buffer(gl.ARRAY_BUFFER, mesh.wallBytes)
      gl.enableVertexAttribArray(6)
      gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, 8, 0)
      gl.enableVertexAttribArray(7)
      gl.vertexAttribIPointer(7, 4, gl.UNSIGNED_BYTE, 8, 4)
      const i = buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.wallIndex)
      gl.bindVertexArray(null)
      this.walls = { vao, count: mesh.wallIndex.length, buffers: [f, b, i] }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
  }

  private uploadRest(gl: WebGL2RenderingContext, mesh: UploadData, buffer: (target: number, data: ArrayBufferView) => WebGLBuffer) {
    // Roofs
    {
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      const f = buffer(gl.ARRAY_BUFFER, mesh.roofFloats)
      const S = 40
      const float = (loc: number, size: number, offset: number) => {
        gl.enableVertexAttribArray(loc)
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, S, offset)
      }
      float(0, 3, 0); float(1, 3, 12); float(2, 2, 24); float(3, 1, 32); float(4, 1, 36)
      const b = buffer(gl.ARRAY_BUFFER, mesh.roofBytes)
      gl.enableVertexAttribArray(5)
      gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, 4, 0)
      const i = buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.roofIndex)
      gl.bindVertexArray(null)
      this.roofs = { vao, count: mesh.roofIndex.length, buffers: [f, b, i] }
    }
    // One dynamic buffer holds up to three consecutive batches of visible instances.
    this.treeBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.treeBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.treeBatches!.data.byteLength, gl.DYNAMIC_DRAW)
    const shape = (m: { data: Float32Array; index: Uint16Array }): GpuMesh => {
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      const v = buffer(gl.ARRAY_BUFFER, m.data)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0)
      gl.enableVertexAttribArray(1)
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12)
      gl.enableVertexAttribArray(2)
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24)
      gl.bindBuffer(gl.ARRAY_BUFFER, this.treeBuffer)
      gl.enableVertexAttribArray(3)
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, 0)
      gl.vertexAttribDivisor(3, 1)
      const i = buffer(gl.ELEMENT_ARRAY_BUFFER, m.index)
      gl.bindVertexArray(null)
      return { vao, count: m.index.length, buffers: [v, i] }
    }
    this.treeShapes = { near: shape(crownMesh(1)), far: shape(crownMesh(0)), conifer: shape(coneMesh(9)) }
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    this.uploadData = null
    this.uploaded = true
  }

  private updateProjection(projection: ArrayLike<number>, chunks: BuildingChunk[]) {
    // Traffic and other dynamic layers redraw the map even when the camera is stationary.
    if (this.lastProjection.every((value, i) => value === projection[i])) return
    this.lastProjection.set(projection)
    this.projectionRevision++
    const s = this.scale
    const local = [s, 0, 0, 0, 0, -s, 0, 0, 0, 0, s, 0, this.origin.x, this.origin.y, 0, 1]
    const m = multiply(projection, local)
    const inv = invert(m)
    this.inverseMatrix = inv
    if (inv) {
      const c = transform(inv, 0, 0, 1, 0)
      if (Math.abs(c[3]) > 1e-12) this.camera = [c[0] / c[3], c[1] / c[3], c[2] / c[3]]
    }
    this.localMatrix.set(m)
    const planes = clipPlanes(this.localMatrix, this.frustum)
    this.visibleBuildings.length = 0
    for (const chunk of chunks) {
      if (boxInFrustum(planes, ...chunk.bounds)) this.visibleBuildings.push(chunk)
    }
    if (!this.wallRanges || !this.roofRanges) {
      const makeRanges = () => ({ counts: new Int32Array(chunks.length), offsets: new Int32Array(chunks.length), length: 0 })
      this.wallRanges = makeRanges()
      this.roofRanges = makeRanges()
    }
    const { wallRanges, roofRanges } = this
    wallRanges.length = collectDrawRanges(this.visibleBuildings, 'wall', wallRanges.counts, wallRanges.offsets)
    roofRanges.length = collectDrawRanges(this.visibleBuildings, 'roof', roofRanges.counts, roofRanges.offsets)
    this.treeVisibilityDirty = true
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.mesh || !this.programs) return
    if (!this.uploaded) {
      if (this.upload(gl)) this.onReady()
      // Ask for the next frame: the next step, or the first frame with the city drawn.
      this.map?.triggerRepaint()
      return
    }
    this.updateProjection(args.defaultProjectionData.mainMatrix, this.mesh.buildingChunks)
    const setCommon = (p: Program) => {
      gl.useProgram(p.program)
      const u = p.uniforms
      if (p.projectionRevision !== this.projectionRevision) {
        gl.uniformMatrix4fv(u.uMatrix, false, this.localMatrix)
        gl.uniform3f(u.uCamera, this.camera[0], this.camera[1], this.camera[2])
        p.projectionRevision = this.projectionRevision
      }
      if (p.styleRevision === this.styleRevision) return
      p.styleRevision = this.styleRevision
      const night = this.night
      const dim = this.mode === 0 ? night : night * 0.4
      // The real sun over Dobrich (setSun): long warm light in the morning and evening.
      gl.uniform3f(u.uSun, this.sun[0], this.sun[1], this.sun[2])
      const gold = this.golden * (1 - dim)
      gl.uniform3f(u.uSunColor, (0.56 - 0.46 * dim) * (1 + 0.12 * gold), (0.52 - 0.39 * dim) * (1 - 0.08 * gold), (0.44 - 0.22 * dim) * (1 - 0.32 * gold))
      gl.uniform3f(u.uSky, 0.55 - 0.24 * dim, 0.6 - 0.20 * dim, 0.67 - 0.10 * dim)
      gl.uniform3f(u.uBounce, 0.43 - 0.25 * dim, 0.41 - 0.20 * dim, 0.38 - 0.10 * dim)
      gl.uniform1f(u.uMode, this.mode)
      gl.uniform1f(u.uHover, this.hover)
      gl.uniform1f(u.uSelected, this.selected)
      gl.uniform1f(u.uNight, night)
      gl.uniform1f(u.uSnow, this.snow)
    }

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.BLEND)

    const { wall, roof, tree } = this.programs
    if (this.walls && this.wallRanges?.length) {
      setCommon(wall)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.facadeTex)
      gl.uniform1i(wall.uniforms.uTex, 0)
      gl.bindVertexArray(this.walls.vao)
      this.drawBuildings(gl, this.wallRanges)
    }
    if (this.roofs && this.roofRanges?.length) {
      setCommon(roof)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.roofTex)
      gl.uniform1i(roof.uniforms.uTex, 0)
      gl.bindVertexArray(this.roofs.vao)
      this.drawBuildings(gl, this.roofRanges)
    }
    if (this.showTrees && this.treeShapes && this.map && this.map.getZoom() >= 14.6) this.drawTrees(gl, tree, setCommon)

    gl.bindVertexArray(null)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null)
    gl.enable(gl.BLEND)
  }

  private drawBuildings(gl: WebGL2RenderingContext, { counts, offsets, length }: DrawRanges) {
    if (this.multiDraw && length > 1) {
      this.multiDraw.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 0, gl.UNSIGNED_INT, offsets, 0, length)
    } else {
      for (let i = 0; i < length; i++) gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_INT, offsets[i])
    }
  }

  private drawTrees(gl: WebGL2RenderingContext, p: Program, setCommon: (p: Program) => void) {
    const batches = this.treeBatches!
    const { near, far, conifer } = this.treeShapes!
    const changed = this.treeVisibilityDirty && batches.update(this.frustum, this.camera)
    this.treeVisibilityDirty = false
    const [nearCount, farCount, coniferCount] = batches.counts
    const total = nearCount + farCount + coniferCount
    if (!total) return
    if (changed) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.treeBuffer)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batches.data, 0, total * 4)
    }
    setCommon(p)
    const draw = (shape: GpuMesh, count: number, start: number, isConifer: boolean) => {
      if (count === 0) return
      gl.bindVertexArray(shape.vao)
      gl.uniform1f(p.uniforms.uConifer, isConifer ? 1 : 0)
      if (changed) gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, start * 16)
      gl.drawElementsInstanced(gl.TRIANGLES, shape.count, gl.UNSIGNED_SHORT, 0, count)
    }
    draw(near, nearCount, 0, false)
    draw(far, farCount, nearCount, false)
    draw(conifer, coniferCount, nearCount + farCount, true)
  }

  /** The building under a point of the map canvas (CSS pixels), or -1. */
  pick(x: number, y: number): number {
    const mesh = this.mesh
    const map = this.map
    const inv = this.inverseMatrix
    if (!mesh || !map || !inv) return -1
    const canvas = map.getCanvas()
    const nx = (x / canvas.clientWidth) * 2 - 1
    const ny = 1 - (y / canvas.clientHeight) * 2
    const a = transform(inv, nx, ny, -1, 1)
    const b = transform(inv, nx, ny, 1, 1)
    const ox = a[0] / a[3], oy = a[1] / a[3], oz = a[2] / a[3]
    const dx = b[0] / b[3] - ox, dy = b[1] / b[3] - oy, dz = b[2] / b[3] - oz
    const meta = mesh.meta
    const o = [ox, oy, oz]
    const reciprocal = [dx, dy, dz].map((d) => Math.abs(d) < 1e-12 ? Infinity : 1 / d)
    let best = -1
    let bestT = Infinity
    for (const { first, end, bounds } of this.visibleBuildings) {
      if (!rayIntersectsBox(o, reciprocal, ...bounds, bestT)) continue
      for (let i = first; i < end; i++) {
        const k = i * 8
        if (!rayIntersectsBox(o, reciprocal, meta[k], meta[k + 1], meta[k + 4], meta[k + 2], meta[k + 3], meta[k + 6], bestT)) continue
        const t = this.hitBuilding(i, ox, oy, oz, dx, dy, dz)
        if (t < bestT) { bestT = t; best = i }
      }
    }
    return best
  }

  /** Distance along the ray to the walls or the top of building i (Infinity when missed). */
  private hitBuilding(i: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number) {
    const mesh = this.mesh!
    const meta = mesh.meta
    const base = meta[i * 8 + 4], top = meta[i * 8 + 5], ridge = meta[i * 8 + 6]
    const roofTop = top + (ridge - top) * 0.6
    const start = mesh.ringStart[i] * 2, count = mesh.ringCount[i]
    const pts = mesh.rings
    let best = Infinity
    // Top
    if (Math.abs(dz) > 1e-12) {
      const t = (roofTop - oz) / dz
      if (t > 0) {
        const px = ox + dx * t, py = oy + dy * t
        let inside = false
        for (let a = 0, b = count - 1; a < count; b = a++) {
          const xa = pts[start + a * 2], ya = pts[start + a * 2 + 1], xb = pts[start + b * 2], yb = pts[start + b * 2 + 1]
          if (ya > py !== yb > py && px < ((xb - xa) * (py - ya)) / (yb - ya) + xa) inside = !inside
        }
        if (inside) best = t
      }
    }
    // Walls
    for (let a = 0; a < count; a++) {
      const b = (a + 1) % count
      const x1 = pts[start + a * 2], y1 = pts[start + a * 2 + 1], x2 = pts[start + b * 2], y2 = pts[start + b * 2 + 1]
      const ex = x2 - x1, ey = y2 - y1
      const den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-12) continue
      const t = ((x1 - ox) * ey - (y1 - oy) * ex) / den
      const s = ((x1 - ox) * dy - (y1 - oy) * dx) / den
      if (t <= 0 || t >= best || s < 0 || s > 1) continue
      const z = oz + dz * t
      if (z >= base && z <= top) best = t
    }
    return best
  }

  /**
   * The nearest open ground to a place (a street, a square, a yard) with at least `clear` metres to
   * every building, for film props; the place itself when the city is not loaded yet.
   */
  openSpot(lngLat: [number, number], clear = 10): [number, number] {
    const mesh = this.mesh
    if (!mesh) return lngLat
    const m = MercatorCoordinate.fromLngLat(lngLat)
    const px = (m.x - this.origin.x) / this.scale, py = (this.origin.y - m.y) / this.scale
    const pts = mesh.rings
    // Only the buildings within reach matter
    const near: number[] = []
    for (let i = 0; i < mesh.ids.length; i++) {
      const s = mesh.ringStart[i] * 2
      if (Math.abs(pts[s] - px) < 220 && Math.abs(pts[s + 1] - py) < 220) near.push(i)
    }
    const clearance = (x: number, y: number) => {
      let best = Infinity
      for (const i of near) {
        const start = mesh.ringStart[i] * 2, count = mesh.ringCount[i]
        let inside = false
        for (let a = 0, b = count - 1; a < count; b = a++) {
          const xa = pts[start + a * 2], ya = pts[start + a * 2 + 1], xb = pts[start + b * 2], yb = pts[start + b * 2 + 1]
          if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
          const ex = xb - xa, ey = yb - ya
          const k = Math.max(0, Math.min(1, ((x - xa) * ex + (y - ya) * ey) / (ex * ex + ey * ey || 1)))
          best = Math.min(best, Math.hypot(x - xa - ex * k, y - ya - ey * k))
        }
        if (inside) return -1
      }
      return best
    }
    let found: [number, number] = [px, py]
    let bestClear = clearance(px, py)
    // Outwards in rings until a spot is clear enough
    for (let r = 4; r <= 140 && bestClear < clear; r += 4) {
      const steps = Math.max(8, Math.round(r / 3))
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2
        const x = px + Math.cos(a) * r, y = py + Math.sin(a) * r
        const c = clearance(x, y)
        if (c > bestClear) {
          bestClear = c
          found = [x, y]
        }
      }
    }
    return this.toLngLat(found[0], found[1])
  }

  /**
   * A camera heading (degrees) that sees a place over the roofs: no building stands in the line of
   * sight at this pitch, across the whole slow orbit. The nearest such heading to `bearing`.
   */
  viewBearing(lngLat: [number, number], pitch: number, bearing: number, orbit = 0): number {
    const mesh = this.mesh
    if (!mesh) return bearing
    const m = MercatorCoordinate.fromLngLat(lngLat)
    const px = (m.x - this.origin.x) / this.scale, py = (this.origin.y - m.y) / this.scale
    const pts = mesh.rings
    const near: number[] = []
    for (let i = 0; i < mesh.ids.length; i++) {
      const s = mesh.ringStart[i] * 2
      if (Math.abs(pts[s] - px) < 200 && Math.abs(pts[s + 1] - py) < 200) near.push(i)
    }
    const heightAt = (x: number, y: number) => {
      for (const i of near) {
        const start = mesh.ringStart[i] * 2, count = mesh.ringCount[i]
        let inside = false
        for (let a = 0, b = count - 1; a < count; b = a++) {
          const xa = pts[start + a * 2], ya = pts[start + a * 2 + 1], xb = pts[start + b * 2], yb = pts[start + b * 2 + 1]
          if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
        }
        if (inside) return mesh.meta[i * 8 + 5]
      }
      return 0
    }
    const slope = 1 / Math.tan((Math.min(pitch, 85) * Math.PI) / 180)
    // How much of the line of sight is under roofs, looking from the camera along heading b
    const blocked = (b: number) => {
      const r = (b * Math.PI) / 180, dx = -Math.sin(r), dy = -Math.cos(r)
      let worst = 0
      for (let d = 6; d <= 150; d += 4) {
        const over = heightAt(px + dx * d, py + dy * d) + 3 - d * slope
        if (over > worst) worst = over
      }
      return worst
    }
    let best = bearing, bestScore = Infinity
    for (let k = 0; k < 24; k++) {
      const step = Math.ceil(k / 2) * 15 * (k % 2 ? 1 : -1)
      const b = bearing + step
      const score = Math.max(blocked(b), blocked(b + orbit / 2), blocked(b + orbit)) + Math.abs(step) * 0.01
      if (score < bestScore) {
        bestScore = score
        best = b
      }
      if (score < 0.5) break
    }
    return best
  }

  /** Everything the details panel needs about building i. */
  info(i: number): CityBuildingInfo | null {
    const mesh = this.mesh
    if (!mesh || i < 0 || i >= mesh.ids.length) return null
    const start = mesh.ringStart[i] * 2, count = mesh.ringCount[i]
    const ring: [number, number][] = []
    let cx = 0, cy = 0
    for (let k = 0; k < count; k++) {
      const x = mesh.rings[start + k * 2], y = mesh.rings[start + k * 2 + 1]
      cx += x; cy += y
      ring.push(this.toLngLat(x, y))
    }
    ring.push(ring[0])
    const c = this.toLngLat(cx / count, cy / count)
    const meta = mesh.meta
    return {
      index: i,
      id: mesh.ids[i],
      kind: KINDS[mesh.kinds[i]] ?? 'house',
      levels: mesh.levels[i],
      base: meta[i * 8 + 4],
      top: meta[i * 8 + 5],
      ridge: meta[i * 8 + 6],
      areaM2: meta[i * 8 + 7],
      center: { lon: c[0], lat: c[1] },
      ring,
    }
  }

  private toLngLat(x: number, y: number): [number, number] {
    const ll = new MercatorCoordinate(this.origin.x + x * this.scale, this.origin.y - y * this.scale, 0).toLngLat()
    return [ll.lng, ll.lat]
  }
}
