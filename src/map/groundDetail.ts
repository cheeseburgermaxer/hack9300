import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibreMap } from 'maplibre-gl'
import { CITY, CITY3D_AREA } from '../config'

// The ground as a surface, not a flat picture. The aerial photo (and the asphalt, grass and paving
// laid over it) is lit again here, pixel by pixel, from a relief computed in world space: bumps of a
// few metres, ruts, cracks and grain down to a few centimetres. The real sun (setLight) rakes across
// it, so the ground has light and shade that turn with the time of day, and it stays fixed to the
// world as the camera moves, so nothing tiles or swims. Every octave fades out before it gets smaller
// than about two pixels, so distant ground stays calm instead of shimmering.
//
// It is drawn as one multiply pass (src·dst·2) over everything already on the ground, so it costs a
// single cheap full-screen-ish draw and needs no knowledge of what the photo shows.

export const GROUND_DETAIL = 'ground-detail'

const VS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uMatrix;
out vec2 vPos;
void main() {
  vPos = aPos;
  gl_Position = uMatrix * vec4(aPos, 0.0, 1.0);
}`

const FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uSun;
uniform float uRelief;
uniform float uGrain;
uniform float uFade;
uniform int uOctaves;
in vec2 vPos;
out vec4 outColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// Value noise with its analytic gradient: x = value (0..1), yz = d/dp.
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
// 1 while features of this frequency (cycles per metre) cover several pixels, 0 once they would alias.
float band(float freq, float footprint) {
  return 1.0 - smoothstep(0.16, 0.42, freq * footprint);
}

void main() {
  vec2 p = vPos;
  // Metres of ground under this pixel (large far away and in a steep tilt).
  float footprint = max(length(dFdx(p)), length(dFdy(p)));

  // Relief: heights in metres, each octave with about the same slope so big swells and fine grit both read.
  vec2 grad = vec2(0.0);
  float h = 0.0;
  float freq = 0.32;
  float slope = 0.16;
  mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  vec2 q = p;
  for (int o = 0; o < 6; o++) {
    if (o >= uOctaves) break;
    float w = band(freq, footprint);
    if (w <= 0.0) break;
    vec3 n = noised(q * freq + float(o) * 17.13);
    h += (n.x - 0.5) * slope / freq * w;
    grad += n.yz * slope * w;
    q = turn * q;
    freq *= 2.37;
    slope *= 0.92;
  }

  // Raking light from the real sun, relative to how the flat photo is already lit.
  vec3 n = normalize(vec3(-grad, 1.0));
  float flat_ = 0.55 + max(uSun.z, 0.0);
  float lit = (0.55 + max(dot(n, uSun), 0.0)) / flat_;
  // Hollows collect dirt and shade, crests catch light.
  float cavity = 1.0 + clamp(h * 0.45, -0.1, 0.06);
  float light = mix(1.0, lit * cavity, uRelief);

  // Wear and dirt: broad patches that break up the even tone of the photo.
  float patches = noised(p / 21.0).x * 0.6 + noised(p / 6.5 + 3.1).x * 0.4;
  float albedo = 0.94 + 0.12 * patches;
  // Grit: centimetre speckle, only where a pixel still covers less than a few centimetres.
  float grit = hash12(floor(p * 28.0)) - 0.5;
  albedo *= 1.0 + grit * 0.16 * uGrain * band(28.0, footprint * 0.5);

  float f = mix(1.0, light * albedo, uFade);
  // Blended as src * dst * 2: 0.5 leaves the ground unchanged.
  outColor = vec4(vec3(clamp(f, 0.0, 1.9) * 0.5), 1.0);
}`

/** Quality steps: how many relief octaves are drawn. */
export type GroundDetailQuality = 'low' | 'high' | 'max'

export class GroundDetailLayer implements CustomLayerInterface {
  readonly id = GROUND_DETAIL
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const

  private map: MapLibreMap | null = null
  private program: WebGLProgram | null = null
  private uniforms: Record<string, WebGLUniformLocation | null> = {}
  private vao: WebGLVertexArrayObject | null = null
  private buffers: WebGLBuffer[] = []
  private count = 0
  private readonly origin = MercatorCoordinate.fromLngLat(CITY.center)
  private readonly scale = this.origin.meterInMercatorCoordinateUnits()
  private readonly matrix = new Float32Array(16)
  private sun: [number, number, number] = [-0.24, -0.62, 0.75]
  private relief = 1
  private grain = 1
  private octaves = 5

  constructor(quality: GroundDetailQuality = 'high') {
    this.setQuality(quality)
  }

  setQuality(quality: GroundDetailQuality) {
    const octaves = quality === 'low' ? 3 : quality === 'max' ? 6 : 5
    if (octaves === this.octaves) return
    this.octaves = octaves
    this.map?.triggerRepaint()
  }

  /** Sun direction from compass azimuth and altitude (degrees), and how dark it is (0 day … 1 night). */
  setLight(azimuth: number, altitude: number, night: number) {
    const r = Math.PI / 180
    // Under the horizon a soft high light keeps a hint of relief, like the street lamps would.
    const alt = altitude < 2 ? 55 : Math.max(10, altitude)
    const az = altitude < 2 ? 200 : azimuth
    this.sun = [Math.sin(az * r) * Math.cos(alt * r), Math.cos(az * r) * Math.cos(alt * r), Math.sin(alt * r)]
    // Low sun rakes hardest; at night the relief all but disappears.
    const low = altitude < 2 ? 0 : Math.min(1, Math.max(0, (40 - altitude) / 30))
    this.relief = (0.75 + 0.35 * low) * (1 - 0.75 * night)
    this.grain = 1 - 0.6 * night
    this.map?.triggerRepaint()
  }

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext) {
    this.map = map
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error')
      return s
    }
    const program = gl.createProgram()!
    const v = shader(gl.VERTEX_SHADER, VS), f = shader(gl.FRAGMENT_SHADER, FS)
    gl.attachShader(program, v)
    gl.attachShader(program, f)
    gl.linkProgram(program)
    gl.deleteShader(v)
    gl.deleteShader(f)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error')
    this.program = program
    for (const name of ['uMatrix', 'uSun', 'uRelief', 'uGrain', 'uFade', 'uOctaves']) this.uniforms[name] = gl.getUniformLocation(program, name)

    // A grid over the whole 3D city area, in metres from the city centre (small cells keep the
    // interpolated positions exact far from the centre).
    const [west, south, east, north] = CITY3D_AREA
    const toLocal = (lon: number, lat: number) => {
      const m = MercatorCoordinate.fromLngLat([lon, lat])
      return [(m.x - this.origin.x) / this.scale, (this.origin.y - m.y) / this.scale]
    }
    const [x0, y0] = toLocal(west, south)
    const [x1, y1] = toLocal(east, north)
    const N = 40
    const pos = new Float32Array((N + 1) * (N + 1) * 2)
    for (let j = 0, k = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        pos[k++] = x0 + ((x1 - x0) * i) / N
        pos[k++] = y0 + ((y1 - y0) * j) / N
      }
    }
    const index = new Uint16Array(N * N * 6)
    for (let j = 0, k = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1
        index.set([a, b, d, a, d, c], k)
        k += 6
      }
    }
    this.count = index.length
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    const vb = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, vb)
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0)
    const ib = gl.createBuffer()!
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    this.vao = vao
    this.buffers = [vb, ib]
  }

  onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext) {
    if (this.vao) gl.deleteVertexArray(this.vao)
    this.buffers.forEach((b) => gl.deleteBuffer(b))
    if (this.program) gl.deleteProgram(this.program)
    this.vao = null
    this.buffers = []
    this.program = null
    this.map = null
  }

  render(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const map = this.map
    if (!map || !this.program || !this.vao) return
    const zoom = map.getZoom()
    // Comes in with the street detail; zoomed out the photo alone reads better.
    const fade = Math.min(1, Math.max(0, (zoom - 14.4) / 0.9))
    if (fade <= 0) return

    const p = args.defaultProjectionData.mainMatrix
    const s = this.scale, ox = this.origin.x, oy = this.origin.y
    // projection × (scale, flip y, translate to the origin), done in double precision.
    for (let r = 0; r < 4; r++) {
      this.matrix[r] = p[r] * s
      this.matrix[4 + r] = -p[4 + r] * s
      this.matrix[8 + r] = p[8 + r] * s
      this.matrix[12 + r] = p[r] * ox + p[4 + r] * oy + p[12 + r]
    }

    gl.useProgram(this.program)
    const u = this.uniforms
    gl.uniformMatrix4fv(u.uMatrix, false, this.matrix)
    gl.uniform3f(u.uSun, this.sun[0], this.sun[1], this.sun[2])
    gl.uniform1f(u.uRelief, this.relief)
    gl.uniform1f(u.uGrain, this.grain)
    gl.uniform1f(u.uFade, fade)
    gl.uniform1i(u.uOctaves, this.octaves)

    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    // Multiply the colour by 2·src and keep the destination's alpha.
    gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE)
    gl.bindVertexArray(this.vao)
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0)
    gl.bindVertexArray(null)
    // MapLibre's own layers expect premultiplied alpha blending.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }
}
