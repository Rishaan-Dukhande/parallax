export type ExplorerModel = 'projectile' | 'placeholder'
export type EmblemType = 'trail' | 'arrows' | 'speedlines' | 'equations' | 'arc'

// Keys of the live projectile readout (see ProjectileSimContext).
export type ReadoutKey = 't' | 'x' | 'y' | 'vx' | 'vy'

// One flippable card in the explorer's info panel. `story` and `challenges`
// are pure content; `readout` and `math` are rendered live from the simulation
// by ExplorerPanel, so they only carry their copy here.
export type ExplorerCard =
  | { kind: 'story'; id: string; title: string; body: string; question?: string }
  | {
      kind: 'readout'
      id: string
      title: string
      intro: string
      rows: { key: ReadoutKey; label: string; unit: string; note: string }[]
    }
  | { kind: 'math'; id: string; title: string; intro: string }
  | { kind: 'challenges'; id: string; title: string; items: { title: string; hint: string }[] }

export interface ExplorerEntry {
  lessonId: number
  unitId: number
  title: string
  model: ExplorerModel
  emblem?: EmblemType
  /** The main equation or rule, shown in the galaxy preview panel. */
  keyIdea?: string
  /** Starting launch settings for the simulation (projectile only). */
  defaults?: { v0: number; angleDeg: number; h0: number }
  /** Cards shown one at a time in the info panel. */
  cards?: ExplorerCard[]
}

const PROJECTILE_CARDS: ExplorerCard[] = [
  {
    kind: 'story',
    id: 'scenario',
    title: 'The scenario',
    // The boat's distance is random (20–45 m) and shown on the marker above it in the scene.
    body: 'A soccer ball is kicked off a 20 m sea cliff toward a boat floating on the water. The marker above the boat shows how far away it is.',
    question: 'How fast must it be kicked to land on the boat?',
  },
  {
    kind: 'readout',
    id: 'happening',
    title: "What's happening",
    intro: 'These numbers follow the ball while it flies.',
    rows: [
      { key: 't',  label: 'Time (t)',              unit: 's',   note: 'Seconds since the kick.' },
      { key: 'x',  label: 'Distance (x)',          unit: 'm',   note: 'How far the ball is from the base of the cliff.' },
      { key: 'y',  label: 'Height (y)',            unit: 'm',   note: 'Height above the water.' },
      { key: 'vx', label: 'Horizontal speed (vx)', unit: 'm/s', note: 'Never changes, because nothing pushes the ball sideways.' },
      { key: 'vy', label: 'Vertical speed (vy)',   unit: 'm/s', note: 'Grows downward by 9.8 m/s every second.' },
    ],
  },
  {
    kind: 'math',
    id: 'math',
    title: 'The math',
    intro: 'The same two equations drive the ball. Your current values are plugged in.',
  },
  {
    kind: 'challenges',
    id: 'try',
    title: 'Try this',
    items: [
      { title: 'Land on the boat', hint: 'Change v₀ until the ball comes down right on the boat.' },
      { title: 'Double the cliff', hint: 'Set h₀ to 40 m and compare the time in the air with 20 m. Is it twice as long?' },
      { title: 'Go the distance', hint: 'Keep v₀ the same and find the angle that sends the ball farthest from the cliff.' },
    ],
  },
]

export const EXPLORERS: Record<number, ExplorerEntry> = {
  101: { lessonId: 101, unitId: 1, title: 'What is Motion?',       model: 'placeholder', emblem: 'trail',
    keyIdea: 'Motion is a change in position relative to a reference point.' },
  102: { lessonId: 102, unitId: 1, title: 'Velocity vs Speed',     model: 'placeholder', emblem: 'arrows',
    keyIdea: 'Velocity = displacement ÷ time (it has a direction); speed = distance ÷ time.' },
  103: { lessonId: 103, unitId: 1, title: 'Acceleration',          model: 'placeholder', emblem: 'speedlines',
    keyIdea: 'a = Δv ÷ Δt' },
  104: { lessonId: 104, unitId: 1, title: 'Kinematic Equations',   model: 'placeholder', emblem: 'equations',
    keyIdea: 'v = v₀ + at   ·   Δx = v₀t + ½at²' },
  105: {
    lessonId: 105, unitId: 1, title: 'Projectile Motion', model: 'projectile', emblem: 'arc',
    keyIdea: 'Horizontal and vertical motion are independent: x = v₀ₓt, y = h₀ − ½gt²',
    defaults: { v0: 12, angleDeg: 0, h0: 20 },
    cards: PROJECTILE_CARDS,
  },
}

export const UNIT_NAMES: Record<number, string> = {
  1: 'Kinematics',
  2: "Newton's Laws",
  3: 'Work & Energy',
  4: 'Momentum',
  5: 'Universal Gravity',
  6: 'Oscillations',
  7: 'E&M Fields',
  8: 'Rotation',
}

export function hasExplorer(lessonId: number): boolean {
  return lessonId in EXPLORERS
}
