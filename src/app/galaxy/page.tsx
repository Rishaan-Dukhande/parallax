'use client'
import { useState, useRef, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Sidebar from '@/components/layout/Sidebar'
import TopBar from '@/components/layout/TopBar'
import { UNIT_CONSTELLATIONS } from '@/lib/constellations'
import { hasExplorer, EXPLORERS } from '@/lib/explorers'
import CelestialBody from '@/components/galaxy/CelestialBody'
import UnitArrivalCutscene from '@/components/galaxy/UnitArrivalCutscene'
import StarField from '@/components/galaxy/StarField'
import UnitGalaxy, { type GalaxyType } from '@/components/galaxy/UnitGalaxy'
import { useHoverIntent } from '@/hooks/useHoverIntent'

// ─────────────────────────────────────────────
// SPIRAL MATH — outer galaxy layout
// Archimedean: r = A + B·φ, nodes at equal Δφ
// ─────────────────────────────────────────────
const SPIRAL_A = 14, SPIRAL_B = 4.5
const SPIRAL_CX = 55, SPIRAL_CY = 53
const SPIRAL_THETA = -Math.PI / 2           // start pointing up
const SPIRAL_PHI_STEP = (2.5 * Math.PI) / 7 // ~64° per node
// Unit IDs in spiral order, center → outer
const SPIRAL_ORDER = [1, 2, 3, 4, 5, 8, 6, 7]

function spiralPt(phi: number) {
  const r = SPIRAL_A + SPIRAL_B * phi
  const theta = SPIRAL_THETA + phi
  const x = SPIRAL_CX + r * Math.cos(theta)
  const y = SPIRAL_CY + r * Math.sin(theta)
  // Unit tangent along spiral
  const tx = SPIRAL_B * Math.cos(theta) - r * Math.sin(theta)
  const ty = SPIRAL_B * Math.sin(theta) + r * Math.cos(theta)
  const tLen = Math.sqrt(tx * tx + ty * ty) || 1
  return { x, y, tx: tx / tLen, ty: ty / tLen }
}

// Cubic-bezier path that smoothly follows the spiral between node indices i and j
function spiralSeg(i: number, j: number): string {
  const p0 = spiralPt(i * SPIRAL_PHI_STEP)
  const p3 = spiralPt(j * SPIRAL_PHI_STEP)
  const chord = Math.sqrt((p3.x - p0.x) ** 2 + (p3.y - p0.y) ** 2)
  const t = chord * 0.38
  return [
    `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)}`,
    `C ${(p0.x + t * p0.tx).toFixed(1)} ${(p0.y + t * p0.ty).toFixed(1)}`,
    `  ${(p3.x - t * p3.tx).toFixed(1)} ${(p3.y - t * p3.ty).toFixed(1)}`,
    `  ${p3.x.toFixed(1)} ${p3.y.toFixed(1)}`,
  ].join(' ')
}

// Outward-curving arc for unlock indicator lines (purple)
function unlockArc(ax: number, ay: number, bx: number, by: number): string {
  const mx = (ax + bx) / 2, my = (ay + by) / 2
  const dx = bx - ax, dy = by - ay
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const p1x = dy / len, p1y = -dx / len
  const dot = (SPIRAL_CX - mx) * p1x + (SPIRAL_CY - my) * p1y
  const cpx = (mx + 8 * (dot >= 0 ? -p1x : p1x)).toFixed(1)
  const cpy = (my + 8 * (dot >= 0 ? -p1y : p1y)).toFixed(1)
  return `M ${ax} ${ay} Q ${cpx} ${cpy} ${bx} ${by}`
}

// ─────────────────────────────────────────────
// HELPER: Calculate star-branch positions
// Lesson 1 → center (50, 50)
// Lessons 2-N → evenly spaced around a circle
// ─────────────────────────────────────────────
function getStarPositions(count: number, radius = 28) {
  return Array.from({ length: count }, (_, i) => {
    if (i === 0) return { x: 50, y: 50 } // first lesson always center
    const angle = ((i - 1) / (count - 1)) * 2 * Math.PI
    return {
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
    }
  })
}

// ─────────────────────────────────────────────
// UNIT DATA
// subUnits no longer need x/y — positions are
// calculated automatically by getStarPositions
// ─────────────────────────────────────────────
const UNITS = [
  {
    id: 1, name: 'Kinematics', x: 55, y: 39,
    galaxyType: 'spiral' as GalaxyType,
    state: 'done',
    concepts: '5/5', labs: '3/3', assessment: 96,
    unlocks: [2], prereqs: [],
    description: 'Motion, velocity, and acceleration — the language of moving objects.',
    unlockNote: "Unlocks: Newton's Laws",
    subUnits: [
      { id: 101, name: 'What is Motion?', state: 'done', type: 'lesson' },
      { id: 102, name: 'Velocity vs Speed', state: 'done', type: 'lesson' },
      { id: 103, name: 'Acceleration', state: 'done', type: 'lesson' },
      { id: 104, name: 'Kinematic Equations', state: 'done', type: 'lesson' },
      { id: 105, name: 'Projectile Motion', state: 'done', type: 'lesson' },
    ],
    bossState: 'done',
  },
  {
    id: 2, name: "Newton's Laws", x: 72, y: 45,
    galaxyType: 'barred-spiral' as GalaxyType,
    state: 'done',
    concepts: '5/5', labs: '2/3', assessment: 82,
    unlocks: [3], prereqs: [1],
    description: 'Force, mass, and acceleration — the rules that govern every push and pull.',
    unlockNote: "Requires: Kinematics · Unlocks: Work & Energy",
    subUnits: [
      { id: 201, name: "Newton's 1st Law", state: 'done', type: 'lesson' },
      { id: 202, name: "Newton's 2nd Law", state: 'active', type: 'lesson' },
      { id: 203, name: "Newton's 3rd Law", state: 'locked', type: 'lesson' },
      { id: 204, name: 'Friction & Normal Forces', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 3, name: 'Work & Energy', x: 74, y: 68,
    galaxyType: 'elliptical' as GalaxyType,
    state: 'active',
    concepts: '3/5', labs: '2/3', assessment: 82,
    unlocks: [4], prereqs: [2],
    description: 'Explore kinetic energy, potential energy, and conservation principles.',
    unlockNote: "Requires: Newton's Laws · Unlocks: Momentum",
    subUnits: [
      { id: 301, name: 'What is Work?', state: 'done', type: 'lesson' },
      { id: 302, name: 'Kinetic Energy', state: 'done', type: 'lesson' },
      { id: 303, name: 'Potential Energy', state: 'active', type: 'lesson' },
      { id: 304, name: 'Conservation of Energy', state: 'locked', type: 'lesson' },
      { id: 305, name: 'Power', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 4, name: 'Momentum', x: 49, y: 81,
    galaxyType: 'colliding' as GalaxyType,
    state: 'locked',
    concepts: '0/5', labs: '0/3', assessment: 0,
    unlocks: [5], prereqs: [3],
    description: 'The physics of collisions and conservation in isolated systems.',
    unlockNote: "Requires: Work & Energy · Unlocks: Universal Gravity",
    subUnits: [
      { id: 401, name: 'What is Momentum?', state: 'locked', type: 'lesson' },
      { id: 402, name: 'Impulse', state: 'locked', type: 'lesson' },
      { id: 403, name: 'Collisions', state: 'locked', type: 'lesson' },
      { id: 404, name: 'Elastic Collisions', state: 'locked', type: 'lesson' },
      { id: 405, name: 'Center of Mass', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 5, name: 'Universal Gravity', x: 22, y: 61,
    galaxyType: 'ring' as GalaxyType,
    state: 'locked',
    concepts: '0/5', labs: '0/3', assessment: 0,
    unlocks: [8], prereqs: [4],
    description: 'Orbital mechanics and gravitational fields across the cosmos.',
    unlockNote: "Requires: Momentum · Unlocks: Rotation",
    subUnits: [
      { id: 501, name: "Newton's Law of Gravity", state: 'locked', type: 'lesson' },
      { id: 502, name: 'Gravitational Fields', state: 'locked', type: 'lesson' },
      { id: 503, name: 'Orbital Motion', state: 'locked', type: 'lesson' },
      { id: 504, name: 'Escape Velocity', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 8, name: 'Rotation', x: 31, y: 22,
    galaxyType: 'pinwheel' as GalaxyType,
    state: 'locked',
    concepts: '0/5', labs: '0/3', assessment: 0,
    unlocks: [6], prereqs: [5],
    description: 'Angular motion, torque, and rotational inertia — the spinning side of mechanics.',
    unlockNote: 'Requires: Universal Gravity · Unlocks: Oscillations',
    subUnits: [
      { id: 801, name: 'Angular Motion', state: 'locked', type: 'lesson' },
      { id: 802, name: 'Torque', state: 'locked', type: 'lesson' },
      { id: 803, name: 'Moment of Inertia', state: 'locked', type: 'lesson' },
      { id: 804, name: 'Angular Momentum', state: 'locked', type: 'lesson' },
      { id: 805, name: 'Rolling Motion', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 6, name: 'Oscillations', x: 74, y: 13,
    galaxyType: 'pulsing' as GalaxyType,
    state: 'locked',
    concepts: '0/5', labs: '0/3', assessment: 0,
    unlocks: [7], prereqs: [8],
    description: 'Springs, pendulums, and the mathematics of repeating motion.',
    unlockNote: 'Requires: Rotation · Unlocks: E&M Fields',
    subUnits: [
      { id: 601, name: 'Simple Harmonic Motion', state: 'locked', type: 'lesson' },
      { id: 602, name: 'Spring Forces', state: 'locked', type: 'lesson' },
      { id: 603, name: 'Pendulums', state: 'locked', type: 'lesson' },
      { id: 604, name: 'Energy in SHM', state: 'locked', type: 'lesson' },
      { id: 605, name: 'Damped Oscillations', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
  {
    id: 7, name: 'E&M Fields', x: 104, y: 53,
    galaxyType: 'jets' as GalaxyType,
    state: 'locked',
    concepts: '0/5', labs: '0/3', assessment: 0,
    unlocks: [], prereqs: [6],
    description: 'Electric fields, magnetic forces, and electromagnetism.',
    unlockNote: 'Requires: Oscillations · Final Unit',
    subUnits: [
      { id: 701, name: "Coulomb's Law", state: 'locked', type: 'lesson' },
      { id: 702, name: 'Electric Fields', state: 'locked', type: 'lesson' },
      { id: 703, name: 'Magnetic Forces', state: 'locked', type: 'lesson' },
      { id: 704, name: 'Lorentz Force', state: 'locked', type: 'lesson' },
    ],
    bossState: 'locked',
  },
]

const UNIT_EDGES = [
  [1, 2], [2, 3], [3, 4], [4, 5], [5, 8], [8, 6], [6, 7],
]

// prereqs[uid] = list of unit IDs that must be done before uid unlocks
const UNIT_PREREQS: Record<number, number[]> = (() => {
  const p: Record<number, number[]> = {}
  for (const unit of UNITS) p[unit.id] = []
  for (const edge of UNIT_EDGES) {
    const parent = edge[0], child = edge[1]
    if (!p[child]) p[child] = []
    p[child].push(parent)
  }
  return p
})()

function getUnitMasteryPct(unit: typeof UNITS[number], userStars: Record<number, number>): number {
  const maxStars = unit.subUnits.length * 3
  if (maxStars === 0) return 0
  const earnedStars = unit.subUnits.reduce((sum, s) => sum + (userStars[s.id] || 0), 0)
  return Math.round((earnedStars / maxStars) * 100)
}

const stateColor = (state: string) => ({
  done: '#00F0FF', active: '#00FF88', locked: '#2A2D40',
}[state] || '#2A2D40')

const typeColor = (type: string) => ({
  lesson: '#00F0FF', intermediate: '#FF6B2B', boss: '#FF0044',
}[type] || '#00F0FF')

async function fetchUserStars(): Promise<Record<number, number>> {
  try {
    const res = await fetch('/api/progress/stars')
    if (!res.ok) return {}
    return await res.json()
  } catch {
    return {}
  }
}

async function fetchBeatenBosses(): Promise<Set<number>> {
  try {
    const res = await fetch('/api/progress/bosses')
    if (!res.ok) return new Set()
    const ids: number[] = await res.json()
    return new Set(ids)
  } catch {
    return new Set()
  }
}

function getLessonVisualState(
  lessonId: number,
  userStars: Record<number, number>,
  hardcodedState: string
): { state: 'done' | 'active' | 'locked' | 'newly-unlocked', stars: number } {
  const stars = userStars[lessonId] || 0
  const lessonNum = lessonId % 100

  if (stars >= 2) return { state: 'done', stars }

  if (lessonNum === 1) {
    return { state: stars >= 1 ? 'active' : 'newly-unlocked', stars }
  }

  const previousId = lessonId - 1
  const previousStars = userStars[previousId] || 0

  if (previousStars >= 2) {
    return { state: stars >= 1 ? 'active' : 'newly-unlocked', stars }
  }

  return { state: 'locked', stars }
}

// ─────────────────────────────────────────────
// HOVER UI — unit popup (outer galaxy) + lesson panel (inner galaxy)
// ─────────────────────────────────────────────
const GLASS: React.CSSProperties = {
  background: 'rgba(20,24,48,0.85)',
  backdropFilter: 'blur(14px)',
  WebkitBackdropFilter: 'blur(14px)',
  border: '1px solid rgba(255,255,255,0.08)',
  boxShadow: '0 12px 40px rgba(0,0,0,0.45)',
}
const MONO = 'JetBrains Mono, monospace'
const SANS = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
const LESSON_CARD_COUNT = 4

function UnitPopup({ unit, anchor, state, lessonsDone, mastery, onEnter, onLeave }: {
  unit: (typeof UNITS)[number]
  anchor: DOMRect
  state: 'done' | 'active' | 'locked'
  lessonsDone: number
  mastery: number
  onEnter: () => void
  onLeave: () => void
}) {
  const W = 300, GAP = 14, EST_H = 230
  const flip = anchor.right + GAP + W > window.innerWidth - 8
  const left = flip ? anchor.left - GAP - W : anchor.right + GAP
  const top = Math.max(8, Math.min(anchor.top + anchor.height / 2 - EST_H / 2, window.innerHeight - EST_H - 8))
  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      style={{
        ...GLASS, position: 'fixed', left, top, width: W, zIndex: 40,
        borderRadius: 16, padding: 18,
        transformOrigin: flip ? 'right center' : 'left center',
        animation: 'popIn 150ms ease-out',
      }}
    >
      <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text-primary)', marginBottom: 6 }}>{unit.name}</div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 12 }}>{unit.description}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: MONO, color: 'var(--text-secondary)', marginBottom: 6 }}>
        <span>Lessons complete</span>
        <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{lessonsDone}/{unit.subUnits.length}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: MONO, color: 'var(--text-secondary)', marginBottom: 12 }}>
        <span>Mastery</span>
        <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>{mastery}%</span>
      </div>
      <div style={{ fontSize: 11, fontFamily: MONO, color: state === 'locked' ? '#FF8A9B' : 'var(--cyan)', lineHeight: 1.5 }}>
        {state === 'locked' ? '🔒 ' : '⚡ '}{unit.unlockNote}
      </div>
    </div>
  )
}

function MoonIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden style={{ flexShrink: 0 }}>
      <defs>
        <radialGradient id="moon-icon" cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#E3E5EC" />
          <stop offset="60%" stopColor="#A9ADBA" />
          <stop offset="100%" stopColor="#5E6272" />
        </radialGradient>
      </defs>
      <circle cx="5" cy="5" r="4.5" fill="url(#moon-icon)" />
    </svg>
  )
}

function LessonPanel({ open, lesson, visual, cardIdx, setCardIdx, onEnter, onLeave, onExplore }: {
  open: boolean
  lesson: { id: number; name: string } | undefined
  visual: { state: 'done' | 'active' | 'locked' | 'newly-unlocked'; stars: number } | null
  cardIdx: number
  setCardIdx: React.Dispatch<React.SetStateAction<number>>
  onEnter: () => void
  onLeave: () => void
  onExplore: () => void
}) {
  const explorer = lesson ? EXPLORERS[lesson.id] : undefined
  const locked = visual?.state === 'locked'
  const stars = visual?.stars ?? 0
  const starRow = (
    <span style={{ fontSize: 20, letterSpacing: 3, color: '#FFD84D' }}>
      {[1, 2, 3].map(n => (n <= stars ? '★' : '☆')).join('')}
    </span>
  )
  const story = explorer?.cards?.find(c => c.kind === 'story')
  const status = locked ? '🔒 Locked — finish the previous lesson (2★) to unlock'
    : visual?.state === 'done' ? '✓ Completed'
    : visual?.state === 'active' ? '▶ In progress' : '🔓 Ready to start'

  const label = (t: string) => (
    <div style={{ fontSize: 10, fontFamily: MONO, letterSpacing: 1.5, color: 'var(--text-muted)', marginBottom: 10 }}>{t}</div>
  )
  const body = { fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.7 } as const

  let card: React.ReactNode = null
  if (lesson) {
    if (cardIdx === 0) card = (
      <>
        {label('OVERVIEW')}
        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-primary)', marginBottom: 12 }}>{lesson.name}</div>
        <div style={{ marginBottom: 14 }}>{starRow}</div>
        <div style={body}>
          {explorer ? `You'll learn ${lesson.name.toLowerCase()} by experimenting hands-on.` : `You'll learn the core ideas behind ${lesson.name.toLowerCase()}.`}
        </div>
      </>
    )
    else if (cardIdx === 1) card = (
      <>
        {label('REAL-WORLD SCENARIO')}
        {story && story.kind === 'story' ? (
          <>
            <div style={body}>{story.body}</div>
            {story.question && <div style={{ ...body, color: 'var(--cyan)', marginTop: 12 }}>{story.question}</div>}
          </>
        ) : <div style={{ ...body, fontStyle: 'italic' }}>Coming soon</div>}
      </>
    )
    else if (cardIdx === 2) card = (
      <>
        {label('KEY IDEA')}
        <div style={{ fontSize: 17, fontFamily: MONO, color: 'var(--text-primary)', lineHeight: 1.6 }}>
          {explorer?.keyIdea ?? lesson.name}
        </div>
      </>
    )
    else card = (
      <>
        {label('YOUR PROGRESS')}
        <div style={{ marginBottom: 14 }}>{starRow}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 13, color: 'var(--text-secondary)', fontFamily: SANS }}>
          <MoonIcon size={14} />
          <span>Moons = stars earned</span>
        </div>
        <div style={body}>{status}</div>
      </>
    )
  }

  const arrow = (dir: -1 | 1) => {
    const disabled = dir === -1 ? cardIdx === 0 : cardIdx === LESSON_CARD_COUNT - 1
    return (
      <button
        onClick={() => setCardIdx(i => Math.max(0, Math.min(LESSON_CARD_COUNT - 1, i + dir)))}
        disabled={disabled}
        aria-label={dir === -1 ? 'Previous card' : 'Next card'}
        style={{
          width: 32, height: 32, borderRadius: '50%', border: '1px solid var(--border-hi)',
          background: 'transparent', color: 'var(--text-primary)', fontSize: 14,
          opacity: disabled ? 0.3 : 1, cursor: disabled ? 'default' : 'pointer',
        }}
      >{dir === -1 ? '←' : '→'}</button>
    )
  }

  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      style={{
        ...GLASS, position: 'absolute', top: 0, right: 0, bottom: 0, width: 380, zIndex: 25,
        borderRadius: '16px 0 0 16px', padding: 24, display: 'flex', flexDirection: 'column',
        transform: open ? 'translateX(0)' : 'translateX(24px)',
        opacity: open ? 1 : 0,
        pointerEvents: open ? 'auto' : 'none',
        transition: 'transform 200ms ease-out, opacity 200ms ease-out',
        cursor: 'default',
      }}
    >
      <div style={{ flex: 1, overflowY: 'auto' }}>{card}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '16px 0' }}>
        {arrow(-1)}
        <div style={{ display: 'flex', gap: 8 }}>
          {Array.from({ length: LESSON_CARD_COUNT }, (_, i) => (
            <button key={i} onClick={() => setCardIdx(i)} aria-label={`Card ${i + 1}`} style={{
              width: 8, height: 8, padding: 0, borderRadius: '50%', border: 'none', cursor: 'pointer',
              background: i === cardIdx ? 'var(--cyan)' : 'rgba(255,255,255,0.25)',
            }} />
          ))}
        </div>
        {arrow(1)}
      </div>
      <button
        onClick={onExplore}
        disabled={locked}
        style={{
          width: '100%', padding: 14, borderRadius: 999, border: 'none',
          background: locked ? 'var(--border)' : 'var(--cyan)',
          color: locked ? 'var(--text-muted)' : 'var(--bg-base)',
          fontSize: 14, fontWeight: 900, letterSpacing: 1, fontFamily: MONO,
          cursor: locked ? 'not-allowed' : 'pointer',
        }}
      >{locked ? '🔒 Locked' : 'Explore →'}</button>
    </div>
  )
}

function GalaxyPageInner() {
  const router = useRouter()
  const svgRef = useRef<SVGSVGElement>(null)

  const [hoveredUnit, setHoveredUnit] = useState<number | null>(null)
  const [zoomedUnit, setZoomedUnit] = useState<number | null>(null)
  const [isZooming, setIsZooming] = useState(false)
  const [showBossAnimation, setShowBossAnimation] = useState(false)
  const [userStars, setUserStars] = useState<Record<number, number>>({})
  const [beatenBosses, setBeatenBosses] = useState<Set<number>>(new Set())
  const [starsLoaded, setStarsLoaded] = useState(false)
  const [bossesLoaded, setBossesLoaded] = useState(false)
  const [newlyUnlockedUnits, setNewlyUnlockedUnits] = useState<Set<number>>(new Set())
  const [pulsingSegs, setPulsingSegs] = useState<Set<number>>(new Set())
  const [arrivalUnit, setArrivalUnit] = useState<{ id: number, name: string } | null>(null)
  const userStarsRef = useRef<Record<number, number>>({})
  const beatenBossesRef = useRef<Set<number>>(new Set())
  const shownCutscenes = useRef(new Set<number>())

  // Pan state for scrollable canvas
  const [pan, setPan] = useState({ x: -10, y: -10 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 })

  // Hover intent for the outer-galaxy unit popup and the inner-galaxy lesson panel
  const unitHover = useHoverIntent<number>()
  const lessonHover = useHoverIntent<number>()
  const [unitAnchor, setUnitAnchor] = useState<DOMRect | null>(null)
  const [cardIdx, setCardIdx] = useState(0)
  const [hasDragged, setHasDragged] = useState(false)
  const [legendOpen, setLegendOpen] = useState(true)
  const [isTouch, setIsTouch] = useState(false)
  const lastLessonId = useRef<number | null>(null)

  useEffect(() => {
    const mq = window.matchMedia('(hover: none)')
    setIsTouch(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setIsTouch(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Show the first card whenever a different lesson is previewed
  useEffect(() => {
    if (lessonHover.active !== null) {
      lastLessonId.current = lessonHover.active
      setCardIdx(0)
    }
  }, [lessonHover.active])

  // Left/right arrow keys flip preview cards while the panel is open
  useEffect(() => {
    if (lessonHover.active === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setCardIdx(i => Math.min(LESSON_CARD_COUNT - 1, i + 1))
      else if (e.key === 'ArrowLeft') setCardIdx(i => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lessonHover.active])

  const searchParams = useSearchParams()
  const unlockedParam = searchParams.get('unlocked')
  const enterParam = searchParams.get('enter')

  useEffect(() => {
    fetchUserStars().then(stars => {
      setUserStars(stars)
      userStarsRef.current = stars
      setStarsLoaded(true)
    })
    fetchBeatenBosses().then(bosses => {
      setBeatenBosses(bosses)
      beatenBossesRef.current = bosses
      setBossesLoaded(true)
    })

    const handleUpdate = () => {
      fetchUserStars().then(stars => {
        setUserStars(stars)
        userStarsRef.current = stars
      })
      fetchBeatenBosses().then(bosses => {
        setBeatenBosses(bosses)
        beatenBossesRef.current = bosses
      })
    }
    window.addEventListener('progress-updated', handleUpdate)
    return () => window.removeEventListener('progress-updated', handleUpdate)
  }, [])

  useEffect(() => {
    if (!unlockedParam || !starsLoaded || !bossesLoaded) return
    const beatenId = parseInt(unlockedParam)
    if (isNaN(beatenId)) return

    const beatenUnit = UNITS.find(u => u.id === beatenId)
    if (!beatenUnit) return

    // Pan to beaten unit
    setPan({ x: beatenUnit.x - 60, y: beatenUnit.y - 60 })

    // Compute done map from real star data + boss completion
    const stars = userStarsRef.current
    const bosses = beatenBossesRef.current
    const done: Record<number, boolean> = {}
    for (const unit of UNITS) {
      done[unit.id] = unit.subUnits.every(s => {
        const { state } = getLessonVisualState(s.id, stars, s.state)
        return state === 'done'
      }) && bosses.has(unit.id)
    }

    // Units that just became available because beaten unit is done
    const newly = new Set<number>()
    for (const unit of UNITS) {
      if (done[unit.id]) continue
      const prereqs = UNIT_PREREQS[unit.id] || []
      if (prereqs.length > 0 && prereqs.every(p => done[p])) newly.add(unit.id)
    }
    setNewlyUnlockedUnits(newly)

    // Pulse spiral segments adjacent to beaten unit
    const beatenIdx = SPIRAL_ORDER.indexOf(beatenId)
    const pulsing = new Set<number>()
    if (beatenIdx > 0) pulsing.add(beatenIdx - 1)
    if (beatenIdx >= 0 && beatenIdx < SPIRAL_ORDER.length - 1) pulsing.add(beatenIdx)
    setPulsingSegs(pulsing)

    const timer = setTimeout(() => {
      setNewlyUnlockedUnits(new Set())
      setPulsingSegs(new Set())
      router.replace('/galaxy')
    }, 4000)

    return () => clearTimeout(timer)
  }, [unlockedParam, starsLoaded, bossesLoaded])

  // Auto-enter a unit's zoomed view when ?enter=X is present (from lesson completion)
  useEffect(() => {
    if (!enterParam) return
    const enterId = parseInt(enterParam)
    if (isNaN(enterId)) return
    setIsZooming(true)
    setTimeout(() => {
      setZoomedUnit(enterId)
      setHoveredUnit(null)
      setIsZooming(false)
      setPan({ x: -10, y: -10 })
    }, 1200)
    router.replace('/galaxy')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const zoomedUnitData = UNITS.find(u => u.id === zoomedUnit)

  // Derive unit-level done/active/locked from real lesson stars + boss completion
  const unitDone: Record<number, boolean> = {}
  for (const unit of UNITS) {
    unitDone[unit.id] = unit.subUnits.every(s => {
      const { state } = getLessonVisualState(s.id, userStars, s.state)
      return state === 'done'
    }) && beatenBosses.has(unit.id)
  }
  const getUnitDynState = (uid: number): 'done' | 'active' | 'locked' => {
    if (unitDone[uid]) return 'done'
    if ((UNIT_PREREQS[uid] || []).every(p => unitDone[p])) return 'active'
    return 'locked'
  }
  const popupUnit = !zoomedUnit && unitHover.active !== null ? UNITS.find(u => u.id === unitHover.active) : undefined

  // Constellation layout for the current zoomed unit (undefined → hub-and-spoke fallback)
  const constellation = zoomedUnit ? UNIT_CONSTELLATIONS[zoomedUnit] : undefined

  // Calculate star positions: constellation lookup if available, else hub-and-spoke
  const subPositions = zoomedUnitData
    ? constellation
      ? zoomedUnitData.subUnits.map(sub => {
          const star = constellation.stars.find(s => s.lessonId === sub.id)
          return star ?? { x: 50, y: 50 }
        })
      : getStarPositions(zoomedUnitData.subUnits.length)
    : []

  // Check if all lessons in zoomed unit are done (enables boss)
  const allLessonsDone = zoomedUnitData
    ? zoomedUnitData.subUnits.every(s => {
        const { state } = getLessonVisualState(s.id, userStars, s.state)
        return state === 'done'
      })
    : false

  const lessonsDoneCount = zoomedUnitData
    ? zoomedUnitData.subUnits.filter(s => getLessonVisualState(s.id, userStars, s.state).state === 'done').length
    : 0

  // Boss ring radius — wraps the entire constellation
  const BOSS_RING_RADIUS = 38

  // Same destinations as before: explorer lessons go to /explore, others to /learn
  const openLesson = (lessonId: number) => {
    if (hasExplorer(lessonId)) router.push(`/explore/${zoomedUnit}/${lessonId}`)
    else router.push(`/learn/${zoomedUnit}/${lessonId}`)
  }

  const handleEnterUnit = (unit: (typeof UNITS)[number]) => {
    const everVisited = unit.subUnits.some(s => (userStars[s.id] || 0) > 0)
    if (!everVisited && !shownCutscenes.current.has(unit.id) && getUnitDynState(unit.id) !== 'locked') {
      shownCutscenes.current.add(unit.id)
      setArrivalUnit({ id: unit.id, name: unit.name })
      return
    }
    setIsZooming(true)
    setTimeout(() => {
      setZoomedUnit(unit.id)
      unitHover.close()
      setHoveredUnit(null)
      setIsZooming(false)
      setPan({ x: -10, y: -10 })
    }, 1200)
  }

  const handleExitUnit = () => {
    setIsZooming(true)
    setShowBossAnimation(false)
    setTimeout(() => {
      setZoomedUnit(null)
      lessonHover.close()
      setHoveredUnit(null)
      setIsZooming(false)
    }, 800)
  }

  // Mouse handlers for panning
  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true)
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
  }

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return
    if (!hasDragged) setHasDragged(true)
    const dx = (e.clientX - dragStart.current.x) * 0.12
    const dy = (e.clientY - dragStart.current.y) * 0.12
    setPan({ x: dragStart.current.panX - dx, y: dragStart.current.panY - dy })
  }

  const handleMouseUp = () => setIsDragging(false)

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-base)' }}>
      <Sidebar />
      <main style={{ marginLeft: 'var(--sidebar-width)', flex: 1, display: 'flex', flexDirection: 'column' }}>
        <TopBar
          sans
          title={zoomedUnit ? (zoomedUnitData?.name ?? '') : 'Parallax galaxy'}
          subtitle={zoomedUnitData ? `Unit ${zoomedUnitData.id} · ${lessonsDoneCount} of ${zoomedUnitData.subUnits.length} lessons complete` : undefined}
          activeTab="Energy"
        />

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>

          {/* ── LEFT: STAR MAP CANVAS ── */}
          <div style={{
            position: 'relative', overflow: 'hidden', flex: 1,
            background: 'linear-gradient(to bottom, #0B1026 0%, #1A1F4D 100%)',
            cursor: isDragging ? 'grabbing' : 'grab',
          }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onClick={() => { if (isTouch) { unitHover.close(); lessonHover.close() } }}
          >

            {/* Star field background — rendered at z=0 behind everything */}
            <StarField />

            {/* Back button */}
            {zoomedUnit && (
              <button onClick={handleExitUnit} className="gx-pill" style={{
                position: 'absolute', top: 16, left: 16, zIndex: 20,
                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-hi)',
                borderRadius: 999, padding: '8px 16px', color: 'var(--text-primary)',
                fontSize: 13, fontWeight: 500, fontFamily: SANS, letterSpacing: 'normal',
                cursor: 'pointer',
              }}>← All units</button>
            )}

            {/* Drag hint — fades out after the first drag */}
            <div style={{
              position: 'absolute', top: 16, right: 16, zIndex: 20, pointerEvents: 'none',
              padding: '5px 12px', borderRadius: 999,
              background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)',
              fontSize: 12, color: 'var(--text-muted)', fontFamily: SANS, letterSpacing: 'normal',
              opacity: hasDragged ? 0 : 0.8, transition: 'opacity 600ms ease',
            }}>
              Drag to explore
            </div>

            {/* Boss appearing animation overlay */}
            {showBossAnimation && (
              <div style={{
                position: 'absolute', inset: 0, zIndex: 30,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'radial-gradient(ellipse at center, #3D000088 0%, transparent 70%)',
                animation: 'pulse-red 1s ease-in-out infinite',
              }}>
                <div style={{
                  textAlign: 'center',
                  animation: 'bossAppear 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
                }}>
                  <div style={{ fontSize: 80, marginBottom: 16, filter: 'drop-shadow(0 0 30px #FF0044)' }}>👾</div>
                  <div style={{ fontSize: 14, color: '#FF0044', fontFamily: 'JetBrains Mono, monospace', fontWeight: 900, letterSpacing: 3 }}>BOSS DETECTED</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 8 }}>All lessons mastered. Face the Singularity.</div>
                  <button
                    onClick={() => { setShowBossAnimation(false); router.push(`/boss/${zoomedUnit}`) }}
                    style={{
                      marginTop: 20, padding: '12px 32px',
                      background: '#FF0044', border: 'none', borderRadius: 4,
                      color: 'white', fontSize: 13, fontWeight: 900,
                      letterSpacing: 2, fontFamily: 'JetBrains Mono, monospace',
                      cursor: 'pointer', boxShadow: '0 0 30px #FF004488',
                    }}>
                    ⚡ ENTER BOSS BATTLE
                  </button>
                </div>
              </div>
            )}

            {/* SVG Canvas */}
            <svg
              ref={svgRef}
              viewBox={`${pan.x} ${pan.y} 120 120`}
              style={{
                width: '100%', height: '100%',
                position: 'absolute', inset: 0,
                transform: isZooming ? 'scale(2.5)' : 'scale(1)',
                transition: 'transform 1.2s cubic-bezier(0.4, 0, 0.2, 1)',
                userSelect: 'none',
              }}
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                {/* Glow filters */}
                <filter id="glow-cyan" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="1.5" result="blur" />
                  <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
                <filter id="glow-red" x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="2" result="blur" />
                  <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
                {/* Boss ring gradient */}
                <radialGradient id="bossGradient" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FF0044" stopOpacity="0" />
                  <stop offset="85%" stopColor="#FF0044" stopOpacity="0" />
                  <stop offset="100%" stopColor="#FF0044" stopOpacity="0.15" />
                </radialGradient>
              </defs>

              {/* ── OUTER GALAXY ── */}
              {!zoomedUnit && (
                <>
                  {/* Spiral track — one bezier segment per consecutive unit pair */}
                  {SPIRAL_ORDER.slice(0, -1).map((uid, i) => {
                    const isPulsing = pulsingSegs.has(i)
                    const isLit = getUnitDynState(uid) !== 'locked' && getUnitDynState(SPIRAL_ORDER[i + 1]) !== 'locked'
                    return (
                      <path key={i} d={spiralSeg(i, i + 1)}
                        fill="none"
                        stroke={isLit || isPulsing ? '#00F0FF' : '#2A3060'}
                        strokeWidth={isPulsing ? 0.9 : isLit ? 0.45 : 0.25}
                        strokeOpacity={isPulsing ? 1 : isLit ? 0.65 : 0.2}
                        strokeDasharray={isLit || isPulsing ? 'none' : '1.5 1.5'}
                        style={isPulsing ? { animation: 'spiral-pulse 1.2s ease-in-out 3' } : {}}
                      />
                    )
                  })}

                  {UNITS.map(unit => {
                    const dynState = getUnitDynState(unit.id)
                    const isNewlyUnlocked = newlyUnlockedUnits.has(unit.id)
                    const isHovered = hoveredUnit === unit.id
                    const color = isNewlyUnlocked ? '#00FF88' : stateColor(dynState)
                    return (
                      <g key={unit.id}
                        style={{ cursor: dynState === 'locked' ? 'default' : 'pointer' }}
                        onMouseEnter={(e) => {
                          setHoveredUnit(unit.id)
                          if (isTouch) return
                          setUnitAnchor(e.currentTarget.querySelector('[data-anchor]')?.getBoundingClientRect() ?? null)
                          unitHover.enter(unit.id)
                        }}
                        onMouseLeave={() => { setHoveredUnit(null); if (!isTouch) unitHover.leave() }}
                        onClick={(e) => {
                          e.stopPropagation()
                          // Touch: first tap previews, second tap on the same node enters
                          if (isTouch && unitHover.active !== unit.id) {
                            setUnitAnchor(e.currentTarget.querySelector('[data-anchor]')?.getBoundingClientRect() ?? null)
                            unitHover.open(unit.id)
                            return
                          }
                          if (dynState !== 'locked') handleEnterUnit(unit)
                        }}
                      >
                        {isHovered && unit.unlocks.map(uid => {
                          const target = UNITS.find(u => u.id === uid)
                          if (!target) return null
                          return (
                            <path key={uid} d={unlockArc(unit.x, unit.y, target.x, target.y)}
                              fill="none"
                              stroke="#9B5DFF" strokeWidth="0.4"
                              strokeOpacity="0.7" strokeDasharray="0.8 0.8"
                            />
                          )
                        })}
                        {(isHovered || dynState === 'active' || isNewlyUnlocked) && (
                          <circle cx={unit.x} cy={unit.y} r={isHovered ? 8 : 7}
                            fill="none" stroke={color} strokeWidth="0.5" strokeOpacity="0.3"
                            style={{ animation: isNewlyUnlocked ? 'unlock-glow 1s ease-in-out 4' : 'pulse-glow 2s ease-in-out infinite' }}
                          />
                        )}
                        <UnitGalaxy
                          unitId={unit.id} cx={unit.x} cy={unit.y} r={5.5}
                          type={unit.galaxyType} name={unit.name}
                          state={dynState} hovered={isHovered}
                        />
                        {/* Transparent hit area — same size as the old node circle */}
                        <circle cx={unit.x} cy={unit.y} r={5.5} data-anchor fill="transparent" stroke="none" />
                        {dynState !== 'locked' && unit.unlocks.length > 0 && (
                          <g>
                            <rect x={unit.x + 4} y={unit.y - 9}
                              width={unit.unlocks.length > 1 ? 8 : 6} height={3.5} rx="1.5"
                              fill={unit.unlocks.length > 1 ? '#9B5DFF' : '#00F0FF'} fillOpacity="0.9"
                            />
                            <text x={unit.x + 8} y={unit.y - 7.3}
                              textAnchor="middle" fontSize="2.2"
                              fill="white" fontWeight="bold" fontFamily="JetBrains Mono, monospace"
                            >+{unit.unlocks.length}</text>
                          </g>
                        )}
                      </g>
                    )
                  })}
                </>
              )}

              {/* ── SUB-UNIT GALAXY ── */}
              {zoomedUnit && zoomedUnitData && (
                <>
                  {/* Boss ring — large circle around entire constellation */}
                  <circle cx="50" cy="50" r={BOSS_RING_RADIUS}
                    fill={allLessonsDone ? 'url(#bossGradient)' : 'none'}
                    stroke={allLessonsDone ? '#FF0044' : '#2A2D40'}
                    strokeWidth={allLessonsDone ? 0.6 : 0.3}
                    strokeDasharray={allLessonsDone ? 'none' : '2 2'}
                    strokeOpacity={allLessonsDone ? 0.8 : 0.3}
                    style={allLessonsDone ? { animation: 'pulse-red 2s ease-in-out infinite' } : {}}
                    filter={allLessonsDone ? 'url(#glow-red)' : undefined}
                  />

                  {/* Boss pill on the ring */}
                  {(() => {
                    const w = allLessonsDone ? 36 : 54, h = 6.2
                    const y = 50 - BOSS_RING_RADIUS
                    return (
                      <g className={allLessonsDone ? 'gx-boss-pill' : undefined}
                        style={{ cursor: allLessonsDone ? 'pointer' : 'default', opacity: allLessonsDone ? 1 : 0.55 }}
                        onClick={allLessonsDone ? (e) => { e.stopPropagation(); setShowBossAnimation(true) } : undefined}
                      >
                        <rect x={50 - w / 2} y={y - h / 2} width={w} height={h} rx={h / 2}
                          fill={allLessonsDone ? 'rgba(255,0,68,0.22)' : 'rgba(20,24,48,0.9)'}
                          stroke={allLessonsDone ? '#FF4D73' : '#3D4266'} strokeWidth="0.3"
                          filter={allLessonsDone ? 'url(#glow-red)' : undefined} />
                        <text x="50" y={y + 0.2} textAnchor="middle" dominantBaseline="middle" fontSize="2.7"
                          fill={allLessonsDone ? '#FFE3E9' : '#8B91B5'} fontFamily={SANS} fontWeight="600"
                          style={{ pointerEvents: 'none', letterSpacing: 'normal' }}>
                          {allLessonsDone ? 'Boss unlocked · Fight' : 'Boss locked · Finish all lessons'}
                        </text>
                      </g>
                    )
                  })()}

                  {/* Clickable boss ring trigger */}
                  {allLessonsDone && (
                    <circle cx="50" cy="50" r={BOSS_RING_RADIUS}
                      fill="transparent" stroke="none"
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => { e.stopPropagation(); setShowBossAnimation(true) }}
                    />
                  )}

                  {/* Galactic mastery radius indicator */}
                  {(() => {
                    const doneCount = zoomedUnitData.subUnits.filter(s => getLessonVisualState(s.id, userStars, s.state).state === 'done').length
                    const total = zoomedUnitData.subUnits.length
                    const radiusPct = 8 + (doneCount / total) * 22
                    return (
                      <circle cx="50" cy="50" r={radiusPct}
                        fill="none" stroke="#00F0FF"
                        strokeWidth="0.2" strokeOpacity="0.12"
                        strokeDasharray="1 2"
                      />
                    )
                  })()}

                  {/* Constellation edges — or hub-and-spoke if no constellation */}
                  {constellation
                    ? constellation.edges.map((edge, i) => {
                        const fromSub = zoomedUnitData.subUnits.find(s => s.id === edge.from)
                        const toSub = zoomedUnitData.subUnits.find(s => s.id === edge.to)
                        if (!fromSub || !toSub) return null
                        const fromPos = subPositions[zoomedUnitData.subUnits.indexOf(fromSub)]
                        const toPos = subPositions[zoomedUnitData.subUnits.indexOf(toSub)]
                        const { state: fromState } = getLessonVisualState(fromSub.id, userStars, fromSub.state)
                        const { state: toState } = getLessonVisualState(toSub.id, userStars, toSub.state)
                        const isLit = fromState !== 'locked' && toState !== 'locked'
                        return (
                          <line key={i}
                            x1={fromPos.x} y1={fromPos.y}
                            x2={toPos.x} y2={toPos.y}
                            stroke={isLit ? typeColor(fromSub.type) : '#1A1D35'}
                            strokeWidth={isLit ? 0.3 : 0.2}
                            strokeOpacity={isLit ? 0.4 : 0.2}
                            strokeDasharray={isLit ? 'none' : '1 1'}
                          />
                        )
                      })
                    : subPositions.slice(1).map((pos, i) => {
                        const sub = zoomedUnitData.subUnits[i + 1]
                        const { state: centerState } = getLessonVisualState(zoomedUnitData.subUnits[0].id, userStars, zoomedUnitData.subUnits[0].state)
                        const { state: subState } = getLessonVisualState(sub.id, userStars, sub.state)
                        const isLit = centerState !== 'locked' && subState !== 'locked'
                        return (
                          <line key={i}
                            x1={50} y1={50}
                            x2={pos.x} y2={pos.y}
                            stroke={isLit ? typeColor(sub.type) : '#1A1D35'}
                            strokeWidth={isLit ? 0.3 : 0.2}
                            strokeOpacity={isLit ? 0.4 : 0.2}
                            strokeDasharray={isLit ? 'none' : '1 1'}
                          />
                        )
                      })
                  }

                  {/* Sub-unit nodes */}
                  {zoomedUnitData.subUnits.map((sub, index) => {
                    const pos = subPositions[index]
                    const isCenter = !constellation && index === 0
                    // Derive effective state from real Supabase stars + sequential unlock logic
                    const { state: effectiveState, stars: realStars } = getLessonVisualState(sub.id, userStars, sub.state)
                    const color = effectiveState === 'locked' ? '#2A2D40' : effectiveState === 'newly-unlocked' ? '#FF0044' : typeColor(sub.type)
                    const isIntermediate = sub.type === 'intermediate'
                    const nodeRadius = isCenter ? 6 : isIntermediate ? 3.5 : 4.5

                    return (
                      <g key={sub.id}
                        className="cb-node"
                        style={{ cursor: effectiveState === 'locked' ? 'default' : 'pointer' }}
                        onMouseEnter={() => { if (!isTouch) lessonHover.enter(sub.id) }}
                        onMouseLeave={() => { if (!isTouch) lessonHover.leave() }}
                        onClick={(e) => {
                          e.stopPropagation()
                          // Touch: first tap previews, second tap on the same node opens it
                          if (isTouch && lessonHover.active !== sub.id) {
                            lessonHover.open(sub.id)
                            return
                          }
                          if (effectiveState !== 'locked') openLesson(sub.id)
                        }}
                      >
                        {/* Transparent hit-area — keeps click target large; unchanged. */}
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={nodeRadius + 6}
                          fill="transparent"
                          stroke="none"
                        />
                        <CelestialBody
                          lessonId={sub.id}
                          cx={pos.x}
                          cy={pos.y}
                          r={nodeRadius}
                          color={color}
                          state={effectiveState}
                          stars={realStars}
                          index={index}
                          lessonName={sub.name}
                          isIntermediate={isIntermediate}
                          isCenter={isCenter}
                        />
                      </g>
                    )
                  })}
                </>
              )}
            </svg>

            {/* Legend */}
            {zoomedUnit && (
              <div
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
                style={{
                  position: 'absolute', bottom: 16, left: 16, zIndex: 20,
                  background: 'rgba(20,24,48,0.8)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)',
                  border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14,
                  padding: legendOpen ? '10px 14px' : '6px 12px', fontFamily: SANS, cursor: 'default',
                }}>
                <button onClick={() => setLegendOpen(o => !o)} aria-expanded={legendOpen} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, width: '100%',
                  background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                  color: 'var(--text-secondary)', fontSize: 12, fontWeight: 600, fontFamily: SANS,
                }}>
                  <span>Legend</span><span aria-hidden>{legendOpen ? '–' : '+'}</span>
                </button>
                {legendOpen && (
                  <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #BDE9F2, #2E8CA6 60%, #0E3544)' }} />Lit = completed
                    </li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#2A2D40', border: '1px solid #3D4266' }} />In shadow = locked
                    </li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#7FD6E6', boxShadow: '0 0 6px 2px rgba(255,243,201,0.6)' }} />Glowing halo = up next
                    </li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <MoonIcon size={10} />Moons = stars earned
                    </li>
                  </ul>
                )}
              </div>
            )}

            {/* Inner galaxy: lesson preview panel (overlays, never resizes the galaxy) */}
            {zoomedUnitData && (() => {
              const lid = lessonHover.active ?? lastLessonId.current
              const lesson = zoomedUnitData.subUnits.find(l => l.id === lid)
              return (
                <LessonPanel
                  open={lessonHover.active !== null}
                  lesson={lesson}
                  visual={lesson ? getLessonVisualState(lesson.id, userStars, lesson.state) : null}
                  cardIdx={cardIdx}
                  setCardIdx={setCardIdx}
                  onEnter={() => { if (lessonHover.active !== null) lessonHover.enter(lessonHover.active) }}
                  onLeave={lessonHover.leave}
                  onExplore={() => lesson && openLesson(lesson.id)}
                />
              )
            })()}
          </div>

        </div>

        {/* Outer galaxy: unit popup beside the hovered node */}
        {popupUnit && unitAnchor && (
          <UnitPopup
            unit={popupUnit}
            anchor={unitAnchor}
            state={getUnitDynState(popupUnit.id)}
            lessonsDone={popupUnit.subUnits.filter(s => getLessonVisualState(s.id, userStars, s.state).state === 'done').length}
            mastery={getUnitMasteryPct(popupUnit, userStars)}
            onEnter={() => unitHover.enter(popupUnit.id)}
            onLeave={unitHover.leave}
          />
        )}
      </main>

      {/* Boss animation keyframe */}
      <style>{`
        @keyframes bossAppear {
          0% { transform: scale(0) rotate(-180deg); opacity: 0; }
          60% { transform: scale(1.2) rotate(10deg); opacity: 1; }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.94); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes spiral-pulse {
          0%, 100% { stroke-opacity: 0.2; }
          50% { stroke-opacity: 1; }
        }
        .gx-pill { transition: box-shadow 150ms ease, background 150ms ease, border-color 150ms ease; }
        .gx-pill:hover { background: rgba(0,240,255,0.14) !important; border-color: var(--cyan) !important; box-shadow: 0 0 14px rgba(0,240,255,0.45); }
        .gx-boss-pill { transition: opacity 150ms ease; }
        .gx-boss-pill:hover rect { fill: rgba(255,0,68,0.4); }
        @media (prefers-reduced-motion: reduce) { .gx-pill, .gx-boss-pill { transition: none !important; } }
        @keyframes unlock-glow {
          0%, 100% { stroke-opacity: 0.3; }
          40% { stroke-opacity: 1; }
        }
      `}</style>

      {arrivalUnit && (
        <UnitArrivalCutscene
          unitName={arrivalUnit.name}
          onComplete={() => {
            const unitId = arrivalUnit.id
            setArrivalUnit(null)
            handleEnterUnit(UNITS.find(u => u.id === unitId)!)
          }}
        />
      )}
    </div>
  )
}

export default function GalaxyPage() {
  return (
    <Suspense fallback={null}>
      <GalaxyPageInner />
    </Suspense>
  )
}
