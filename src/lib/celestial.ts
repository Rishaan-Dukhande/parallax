import { mulberry32 } from '@/lib/seededRandom'

export type BodyType =
  | 'rocky' | 'ocean' | 'ice' | 'lava' | 'gas' | 'ringed'
  | 'red-dwarf' | 'yellow-star' | 'blue-star' | 'pulsar' | 'comet'

export interface Look {
  type: BodyType
  /** Main color (planet base / star corona / comet glow). */
  c1: string
  /** Secondary color (craters, cracks, deep tones, star core tint). */
  c2: string
  /** Band colors for gas giants and ringed planets. */
  bands: string[]
  /** Ring color for ringed planets. */
  ring: string
  /** Seed for surface detail (craters, bands, turbulence). */
  seed: number
}

interface Palette { c1: string; c2: string; bands?: string[]; ring?: string }

const GAS_BANDS = [
  ['#E8C79A', '#C99262', '#F2DDB8', '#A8693F', '#D9AE82'],
  ['#9FC4E0', '#6C9BC4', '#C9DFEE', '#4F7BA8', '#8DB3D4'],
  ['#D8B0C8', '#B07A9C', '#EBD0E0', '#8A5A7C', '#C79BB6'],
]

const PALETTES: Record<BodyType, Palette[]> = {
  'rocky':       [{ c1: '#B4876A', c2: '#6E4A38' }, { c1: '#9A9AA6', c2: '#5B5B66' }, { c1: '#C9A27A', c2: '#7A5A3C' }],
  'ocean':       [{ c1: '#2E7FD0', c2: '#14407A' }, { c1: '#2AA5B8', c2: '#12596A' }],
  'ice':         [{ c1: '#BFE3F5', c2: '#6FA8D0' }, { c1: '#D6E6F2', c2: '#8FB0CC' }],
  'lava':        [{ c1: '#3A1812', c2: '#FF6A1A' }, { c1: '#2A1520', c2: '#FF3D2E' }],
  'gas':         GAS_BANDS.map(b => ({ c1: b[0], c2: b[3], bands: b })),
  'ringed':      GAS_BANDS.map((b, i) => ({ c1: b[0], c2: b[3], bands: b, ring: ['#E9D9B8', '#CFE4F2', '#EBD0E0'][i] })),
  'red-dwarf':   [{ c1: '#FF5A3A', c2: '#FFD0B0' }],
  'yellow-star': [{ c1: '#FFC83A', c2: '#FFF1B8' }],
  'blue-star':   [{ c1: '#5AA8FF', c2: '#D6ECFF' }],
  'pulsar':      [{ c1: '#B58CFF', c2: '#E8DAFF' }, { c1: '#7FE0FF', c2: '#E0F8FF' }],
  'comet':       [{ c1: '#CFEFFF', c2: '#8FCDEB' }],
}

const GENERATED_TYPES: BodyType[] = [
  'rocky', 'ocean', 'ice', 'lava', 'gas', 'ringed',
  'red-dwarf', 'yellow-star', 'blue-star', 'pulsar', 'comet',
]

function make(type: BodyType, paletteIdx: number, seed: number): Look {
  const list = PALETTES[type]
  const p = list[paletteIdx % list.length]
  return {
    type, c1: p.c1, c2: p.c2,
    bands: p.bands ?? [p.c1, p.c2, p.c1, p.c2, p.c1],
    ring: p.ring ?? '#E9D9B8',
    seed,
  }
}

// Hand-picked looks for Unit 1.
const HAND_PICKED: Record<number, BodyType> = {
  101: 'comet',
  102: 'ocean',
  103: 'blue-star',
  104: 'ringed',
  105: 'rocky',
}

/**
 * The look of a lesson's celestial body.
 * Unit 1 is hand-picked. Every other lesson is GENERATED from its id with a
 * seeded PRNG (seed = lessonId), so the same id always produces the same body
 * — on every render, every page load, and on server and client alike.
 */
export function getLook(lessonId: number): Look {
  const hand = HAND_PICKED[lessonId]
  if (hand) return make(hand, 0, lessonId)
  const rng = mulberry32(lessonId)
  const type = GENERATED_TYPES[Math.floor(rng() * GENERATED_TYPES.length)]
  const paletteIdx = Math.floor(rng() * PALETTES[type].length)
  return make(type, paletteIdx, lessonId)
}
