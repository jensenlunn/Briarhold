// The brush sheet: eight marks of a loaded bristle brush, made in code. Ported from oil-paint (MIT),
// https://patch.gg/blendi/oil-paint, src/oilpaint/brush.js.
//
// Each cell holds one mark laid along +v. r: how thick the paint stands, for the light that rakes across it.
// g: where there is paint at all. b: a slow streak along the bristles, where a second colour was picked up.
// a: the plain mark, for strokes that are small on the canvas: the same touch as one clean shape with no bristles,
// gaps or dry end. The dab shader goes from one to the other by the size of the stroke on screen.
import * as THREE from 'three'

export const BRUSH_COLUMNS = 4
export const BRUSH_ROWS = 2
// large enough that a leaf seen close is not a blown-up picture of a mark
const CELL_WIDTH = 256
const CELL_HEIGHT = 512
// a margin of nothing round each mark, so the small copies of the sheet do not bleed into each other
const MARGIN = { side: 0.9, end: 0.04 }
const INV_SIDE = 1 / MARGIN.side
const INV_END_SPAN = 1 / (1 - 2 * MARGIN.end)

type MarkKind = 'stroke' | 'pressed' | 'curved'

// cells 0..2 and 6: long strokes that run dry. 3 and 7: strokes with a curve. 4 and 5: short pressed dabs
const KINDS: MarkKind[] = ['stroke', 'stroke', 'stroke', 'curved', 'pressed', 'pressed', 'stroke', 'curved']

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

const ease = (t: number) => t * t * (3 - 2 * t)

function noise1(x: number, seed: number) {
  const i = Math.floor(x)
  const f = ease(x - i)
  const s = seed * 57.3
  return hash(i + s) * (1 - f) + hash(i + 1 + s) * f
}

function noise2(x: number, y: number, seed: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const fx = ease(x - i)
  const fy = ease(y - j)
  const s = seed * 13.9
  const j0 = j * 91.7 + s
  const j1 = (j + 1) * 91.7 + s
  const i0 = i * 1.31
  const i1 = (i + 1) * 1.31
  return (hash(i0 + j0) * (1 - fx) + hash(i1 + j0) * fx) * (1 - fy) + (hash(i0 + j1) * (1 - fx) + hash(i1 + j1) * fx) * fy
}

const step = (a: number, b: number, x: number) => {
  const t = (x - a) / (b - a)
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

function fillCell(data: Uint8Array, width: number, cell: number, kind: MarkKind) {
  const column = cell % BRUSH_COLUMNS
  const row = Math.floor(cell / BRUSH_COLUMNS)
  const xBase = column * CELL_WIDTH
  const yBase = row * CELL_HEIGHT
  const seed = cell * 7 + 1
  const bend = kind === 'curved' ? (seed % 2 ? 0.34 : -0.34) : (hash(seed * 3.1) - 0.5) * 0.12
  const pressed = kind === 'pressed'

  for (let y = 0; y < CELL_HEIGHT; y++) {
    const vRaw = (y + 0.5) / CELL_HEIGHT
    const rowIdx = ((yBase + y) * width + xBase) * 4

    if (vRaw < MARGIN.end || vRaw > 1 - MARGIN.end) {
      for (let x = 0; x < CELL_WIDTH; x++) {
        const idx = rowIdx + x * 4
        data[idx] = 0
        data[idx + 1] = 0
        data[idx + 2] = 128
        data[idx + 3] = 0
      }
      continue
    }

    const v = (vRaw - MARGIN.end) * INV_END_SPAN
    const bendOffset = bend * (4 * (v - 0.5) * (v - 0.5) - 0.5)

    if (pressed) {
      const dv = v - 0.5
      const vOver = dv / 0.44
      const vOverSq = vOver * vOver
      const vNoise3 = noise1(v * 3, seed) * 1.5
      const v6 = v * 6
      const v13 = v * 1.3

      for (let x = 0; x < CELL_WIDTH; x++) {
        const idx = rowIdx + x * 4
        const uRaw = ((x + 0.5) / CELL_WIDTH) * 2 - 1
        if (Math.abs(uRaw) > MARGIN.side) {
          data[idx] = 0
          data[idx + 1] = 0
          data[idx + 2] = 128
          data[idx + 3] = 0
          continue
        }
        const ub = uRaw * INV_SIDE - bendOffset
        const uOver = ub / 0.66
        const r = Math.sqrt(uOver * uOver + vOverSq)
        const angle = Math.atan2(dv, ub)
        const edge = 1 + (noise1(angle * 2.2 + 9, seed) - 0.5) * 0.34
        const inside = 1 - step(edge - 0.16, edge, r)
        const paint = inside > 0 ? inside * (noise1(ub * 11, seed + 11) > step(0.55, 1.0, r) * 0.72 ? 1 : 0.25) : 0
        const rim = 1 + (noise2(Math.cos(angle) * 1.2 + 3, Math.sin(angle) * 1.2 + 3, seed) - 0.5) * 0.2
        const plain = 1 - step(rim - 0.1, rim, r)
        let thick = 0
        if (paint > 0) {
          const ridge = noise1(ub * 13 + vNoise3, seed + 31)
          thick = paint * (0.4 + 0.22 * ridge * noise1(ub * 9, seed + 5) + 0.3 * step(0.45, 0.95, r) + 0.12 * noise2(ub * 4, v6, seed))
        }
        const streak = paint > 0 || plain > 0 ? noise2(ub * 3.2, v13, seed + 20) : 0.5
        data[idx] = (thick * 255 + 0.5) | 0
        data[idx + 1] = (paint * 255 + 0.5) | 0
        data[idx + 2] = (streak * 255 + 0.5) | 0
        data[idx + 3] = (plain * 255 + 0.5) | 0
      }
      continue
    }

    // stroke or curved: hoist every v-only computation out of the x loop
    const wobble = (noise1(v * 5, seed + 3) - 0.5) * 0.1
    const half = 0.6 * (0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, v * 1.15))) * (1 + (noise1(v * 7, seed + 1) - 0.5) * 0.1)
    const furrowV = noise1(v * 2.5, seed + 12) * 1.2
    const load = 1 - 0.55 * step(0.1, 0.9, v)
    const sinV = Math.sin(Math.PI * Math.pow(Math.max(0, v), 0.75))
    const plainHalf = 0.62 * Math.pow(Math.max(0, sinV), 0.55) * (1 + (noise1(v * 3, seed + 1) - 0.5) * 0.14)
    const v7 = v * 7
    const v11 = v * 1.1

    for (let x = 0; x < CELL_WIDTH; x++) {
      const idx = rowIdx + x * 4
      const uRaw = ((x + 0.5) / CELL_WIDTH) * 2 - 1
      if (Math.abs(uRaw) > MARGIN.side) {
        data[idx] = 0
        data[idx + 1] = 0
        data[idx + 2] = 128
        data[idx + 3] = 0
        continue
      }
      const ub = uRaw * INV_SIDE - bendOffset
      const a = Math.abs(ub + wobble)
      const side = 1 - step(half - 0.07, half, a)
      const plain = 1 - step(plainHalf - 0.08, plainHalf, Math.abs(ub))

      let paint = 0
      let thick = 0
      if (side > 0) {
        const start = 0.05 + 0.05 * noise1(ub * 5, seed + 2)
        const head = step(start, start + 0.035, v)
        if (head > 0) {
          const end = 0.95 - 0.3 * noise1(ub * 4.5 + 2, seed + 4) - 0.06 * noise1(ub * 19, seed + 6)
          const tail = 1 - step(end - 0.02, end + 0.015, v)
          if (tail > 0) {
            const dryness = step(end - 0.2, end, v)
            const bristle = noise1(ub * 13, seed + 8) * 0.7 + noise1(ub * 31, seed + 9) * 0.3
            const gap = 1 - step(dryness * 0.55 - 0.08, dryness * 0.55, bristle) < 0.5 ? 1 : 0
            paint = side * head * tail * gap
            if (paint > 0) {
              const furrow = noise1(ub * 12 + furrowV, seed + 33) * 0.7 + noise1(ub * 29, seed + 34) * 0.3
              const squeezed = step(half - 0.3, half - 0.06, a)
              thick = paint * (0.3 + 0.22 * furrow * (0.5 + 0.5 * noise1(ub * 11, seed + 13)) + 0.3 * squeezed + 0.25 * load * (1 - step(start, start + 0.25, v)) + 0.1 * noise2(ub * 3, v7, seed + 14))
              if (thick > 1) thick = 1
            }
          }
        }
      }
      const streak = paint > 0 || plain > 0 ? noise2(ub * 3.4, v11, seed + 20) : 0.5
      data[idx] = (thick * 255 + 0.5) | 0
      data[idx + 1] = (paint * 255 + 0.5) | 0
      data[idx + 2] = (streak * 255 + 0.5) | 0
      data[idx + 3] = (plain * 255 + 0.5) | 0
    }
  }
}

function finalizeTexture(data: Uint8Array, width: number, height: number) {
  const texture = new THREE.DataTexture(data, width, height)
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function createBrushSheet() {
  const width = CELL_WIDTH * BRUSH_COLUMNS
  const height = CELL_HEIGHT * BRUSH_ROWS
  const data = new Uint8Array(width * height * 4)
  for (let cell = 0; cell < KINDS.length; cell++) fillCell(data, width, cell, KINDS[cell])
  return finalizeTexture(data, width, height)
}

/** Builds the brush sheet across animation frames so the loading UI stays responsive. */
export async function createBrushSheetAsync(onProgress?: (done: number, total: number) => void) {
  const width = CELL_WIDTH * BRUSH_COLUMNS
  const height = CELL_HEIGHT * BRUSH_ROWS
  const data = new Uint8Array(width * height * 4)
  for (let cell = 0; cell < KINDS.length; cell++) {
    fillCell(data, width, cell, KINDS[cell])
    onProgress?.(cell + 1, KINDS.length)
    if (cell % 2 === 1) await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
  }
  return finalizeTexture(data, width, height)
}
