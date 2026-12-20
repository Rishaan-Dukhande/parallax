'use client'

import { useMemo } from 'react'
import { mulberry32 } from '@/lib/seededRandom'

export type GalaxyType =
  | 'spiral' | 'barred-spiral' | 'elliptical' | 'colliding'
  | 'ring' | 'pulsing' | 'jets' | 'pinwheel'

type UnitState = 'done' | 'active' | 'locked'
interface Dot { x: number; y: number; r: number; o: number; k: number }

// Per-galaxy tilt: rotation (deg) of the disc, and how much it is flattened on
// its minor axis (scaleY 0.5–0.8) so each one looks like a tilted 3D disc.
const TILT: Record<GalaxyType, { deg: number; sy: number }> = {
  'spiral':        { deg: -25, sy: 0.62 },
  'barred-spiral': { deg: 20,  sy: 0.55 },
  'elliptical':    { deg: -10, sy: 0.75 },
  'colliding':     { deg: 35,  sy: 0.70 },
  'ring':          { deg: -40, sy: 0.50 },
  'pulsing':       { deg: 15,  sy: 0.65 },
  'jets':          { deg: 12,  sy: 0.72 },
  'pinwheel':      { deg: -60, sy: 0.60 },
}

// Seconds per full turn. Only these types rotate.
const SPIN_SECONDS: Partial<Record<GalaxyType, number>> = {
  'spiral': 90, 'barred-spiral': 120, 'pinwheel': 30,
}

interface Palette { dots: string[]; core0: string; core1: string; glow: string; accent: string }
const PALETTE: Record<GalaxyType, Palette> = {
  'spiral':        { dots: ['#BFD6FF', '#FFFFFF', '#9EC1FF'], core0: '#FFFFFF', core1: '#FFC46B', glow: '#FFD9A0', accent: '#9EC1FF' },
  'barred-spiral': { dots: ['#FFD9A8', '#FFE9C9', '#FFC27A'], core0: '#FFFFFF', core1: '#FFB45A', glow: '#FFD9A0', accent: '#FFC27A' },
  'elliptical':    { dots: ['#FFF1C9', '#FFE08A', '#FFFFFF'], core0: '#FFFFFF', core1: '#FFD36B', glow: '#FFE7A0', accent: '#FFD36B' },
  'colliding':     { dots: ['#A8E0FF', '#FFFFFF', '#FFB3D9'], core0: '#FFFFFF', core1: '#FFB87A', glow: '#FFD0B0', accent: '#A8E0FF' },
  'ring':          { dots: ['#7CC4FF', '#5AA9FF', '#B5DFFF'], core0: '#FFFFFF', core1: '#FFD84D', glow: '#FFE98A', accent: '#7CC4FF' },
  'pulsing':       { dots: ['#FFD6E8', '#FFFFFF', '#FFB8D4'], core0: '#FFFFFF', core1: '#FF9EC4', glow: '#FFC2DC', accent: '#FFB8D4' },
  'jets':          { dots: ['#CFF4FF', '#FFFFFF', '#9FE8FF'], core0: '#FFFFFF', core1: '#9FE8FF', glow: '#BFEFFF', accent: '#9FE8FF' },
  'pinwheel':      { dots: ['#F4C6FF', '#D9B8FF', '#FFFFFF'], core0: '#FFFFFF', core1: '#D49BFF', glow: '#E6C4FF', accent: '#D9B8FF' },
}
const LOCKED_PALETTE: Palette = { dots: ['#8F96B3', '#A9AFC7', '#767C99'], core0: '#B8BDD3', core1: '#6B7190', glow: '#8F96B3', accent: '#8F96B3' }

// ── Dot generators (local coordinates, centred on 0,0, extent ≈ ±R) ─────────

// LOGARITHMIC SPIRAL: r = a·e^(bθ).
// The radius grows by a constant *factor* per unit of angle (not a constant
// amount like an Archimedean spiral), so the arm keeps the same pitch angle at
// every radius. Real spiral galaxies have arms of this shape. We pick the
// start radius `a` and run θ until r reaches the galaxy radius R, i.e.
// θmax = ln(R / a) / b.
function spiralArms(rng: () => number, o: {
  R: number; a: number; b: number; arms: number; n: number
  startAngles?: number[]; rot?: number; scatter: number; size: number
}): Dot[] {
  const dots: Dot[] = []
  const thetaMax = Math.log(o.R / o.a) / o.b
  for (let k = 0; k < o.arms; k++) {
    const base = o.startAngles ? o.startAngles[k] : (o.rot ?? 0) + (k * 2 * Math.PI) / o.arms
    for (let i = 0; i < o.n; i++) {
      const t = (i + rng() * 0.9) / o.n          // 0 = inner end, 1 = outer end
      const theta = t * thetaMax
      const r = o.a * Math.exp(o.b * theta)
      const ang = base + theta
      dots.push({
        x: r * Math.cos(ang) + (rng() - 0.5) * o.scatter * o.R,
        y: r * Math.sin(ang) + (rng() - 0.5) * o.scatter * o.R,
        r: o.size * (1 - 0.65 * t) * (0.7 + 0.6 * rng()),   // smaller outward
        o: (1 - 0.75 * t) * (0.6 + 0.4 * rng()),            // dimmer outward
        k: Math.floor(rng() * 3),
      })
    }
  }
  return dots
}

function sprinkle(rng: () => number, R: number, n: number, size: number, opacity: number): Dot[] {
  return Array.from({ length: n }, () => {
    const a = rng() * Math.PI * 2
    const r = R * Math.sqrt(rng()) * (0.4 + 0.6 * rng())
    return { x: r * Math.cos(a), y: r * Math.sin(a), r: size * (0.6 + 0.8 * rng()), o: opacity * (0.5 + 0.5 * rng()), k: Math.floor(rng() * 3) }
  })
}

function build(type: GalaxyType, R: number, seed: number) {
  const rng = mulberry32(seed * 7919 + 13)
  let dots: Dot[] = []
  let bar = false
  switch (type) {
    case 'spiral':
      dots = spiralArms(rng, { R, a: R * 0.12, b: 0.22, arms: 2, n: 60, rot: 0.4, scatter: 0.07, size: 0.3 })
      break
    case 'pinwheel':
      dots = spiralArms(rng, { R, a: R * 0.12, b: 0.3, arms: 4, n: 60, rot: 0.2, scatter: 0.05, size: 0.26 })
      break
    case 'barred-spiral': {
      bar = true
      const Lb = R * 0.35
      // Arms leave from the two ends of the bar (angle 0 and π) at radius Lb.
      dots = spiralArms(rng, { R, a: Lb, b: 0.18, arms: 2, n: 60, startAngles: [0, Math.PI], scatter: 0.07, size: 0.3 })
      for (let i = 0; i < 14; i++) {
        dots.push({ x: (rng() * 2 - 1) * Lb, y: (rng() - 0.5) * R * 0.12, r: 0.22, o: 0.9, k: 0 })
      }
      break
    }
    case 'elliptical':
    case 'pulsing':
      dots = sprinkle(rng, R * 0.95, 28, 0.2, 0.55)
      break
    case 'colliding': {
      const place = (d: Dot[], ox: number, oy: number, deg: number, sy: number) => {
        const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180)
        return d.map(p => {
          const y2 = p.y * sy
          return { ...p, x: ox + p.x * c - y2 * s, y: oy + p.x * s + y2 * c }
        })
      }
      const mk = (rot: number) => spiralArms(rng, { R: R * 0.58, a: R * 0.07, b: 0.22, arms: 2, n: 35, rot, scatter: 0.08, size: 0.26 })
      dots = [
        ...place(mk(0), -R * 0.36, -R * 0.06, 0, 1),
        ...place(mk(1.3), R * 0.36, R * 0.08, 50, 0.6),
      ]
      // Faint tidal stream: dots scattered along a curve joining the two cores.
      for (let i = 0; i < 26; i++) {
        const t = rng()
        const x = -R * 0.36 + t * R * 0.72
        const y = -R * 0.06 + t * R * 0.14 - Math.sin(t * Math.PI) * R * 0.3
        dots.push({ x: x + (rng() - 0.5) * R * 0.14, y: y + (rng() - 0.5) * R * 0.14, r: 0.13, o: 0.28, k: 0 })
      }
      break
    }
    case 'ring':
      for (let i = 0; i < 90; i++) {
        const a = rng() * Math.PI * 2
        const r = R * (0.82 + (rng() - 0.5) * 0.14)
        dots.push({ x: r * Math.cos(a), y: r * Math.sin(a), r: 0.2 + rng() * 0.14, o: 0.6 + rng() * 0.4, k: Math.floor(rng() * 3) })
      }
      break
    case 'jets':
      dots = sprinkle(rng, R * 0.5, 14, 0.18, 0.6)
      break
  }
  return { dots: dots.map(d => ({ ...d, x: +d.x.toFixed(2), y: +d.y.toFixed(2), r: +d.r.toFixed(2), o: +d.o.toFixed(2) })), bar }
}

interface Props {
  unitId: number
  cx: number
  cy: number
  /** The unit node radius; the galaxy is drawn slightly larger than it. */
  r: number
  type: GalaxyType
  name: string
  state: UnitState
  hovered: boolean
}

export default function UnitGalaxy({ unitId, cx, cy, r, type, name, state, hovered }: Props) {
  const R = r * 1.35
  const locked = state === 'locked'
  const pal = locked ? LOCKED_PALETTE : PALETTE[type]
  const { dots, bar } = useMemo(() => build(type, R, unitId), [type, R, unitId])
  const tilt = TILT[type]
  const spin = SPIN_SECONDS[type]
  const gid = `ug${unitId}`
  const origin = `${cx}px ${cy}px`
  const box = { transformBox: 'view-box' as const, transformOrigin: origin }
  const Lb = R * 0.35

  const glowEllipse = (scale: number, op: number) => (
    <ellipse key={scale} cx={cx} cy={cy} rx={R * scale} ry={R * scale * 0.85} fill={`url(#${gid}-ell)`} opacity={op} />
  )

  return (
    <g style={{ pointerEvents: 'none' }}>
      <style>{`
        @keyframes ug-spin { to { transform: rotate(360deg); } }
        @keyframes ug-pulse { 0%,100% { transform: scale(0.92); } 50% { transform: scale(1.08); } }
        @keyframes ug-halo { 0%,100% { transform: scale(0.92); opacity: 0.55; } 50% { transform: scale(1.1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .ug-spin, .ug-pulse, .ug-halo { animation: none !important; } }
      `}</style>

      {/* Hover: grow 1.1× and brighten */}
      <g style={{
        ...box,
        transform: hovered ? 'scale(1.1)' : 'scale(1)',
        filter: hovered && !locked ? 'brightness(1.35)' : undefined,
        opacity: locked ? 0.45 : 1,
        transition: 'transform 0.25s ease, filter 0.25s ease',
      }}>
        <defs>
          <radialGradient id={`${gid}-core`}>
            <stop offset="0%" stopColor={pal.core0} />
            <stop offset="35%" stopColor={pal.core1} stopOpacity="0.9" />
            <stop offset="100%" stopColor={pal.core1} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${gid}-ell`}>
            <stop offset="0%" stopColor={pal.core0} stopOpacity="0.95" />
            <stop offset="35%" stopColor={pal.glow} stopOpacity="0.5" />
            <stop offset="70%" stopColor={pal.core1} stopOpacity="0.15" />
            <stop offset="100%" stopColor={pal.core1} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${gid}-halo`}>
            <stop offset="55%" stopColor="#00FF88" stopOpacity="0" />
            <stop offset="80%" stopColor="#00FF88" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#00FF88" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${gid}-jr`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="100%" stopColor={pal.accent} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${gid}-jl`} x1="1" x2="0" y1="0" y2="0">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="100%" stopColor={pal.accent} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Active: soft pulsing halo */}
        {state === 'active' && (
          <circle className="ug-halo" cx={cx} cy={cy} r={R * 1.35} fill={`url(#${gid}-halo)`}
            style={{ ...box, animation: 'ug-halo 2.6s ease-in-out infinite' }} />
        )}
        {/* Done: faint completion ring */}
        {state === 'done' && (
          <circle cx={cx} cy={cy} r={R * 1.08} fill="none" stroke="#00F0FF" strokeWidth="0.25" strokeOpacity="0.4" />
        )}

        {/* Tilt: flatten along the minor axis, then rotate, so the disc looks 3D */}
        <g transform={`translate(${cx} ${cy}) rotate(${tilt.deg}) scale(1 ${tilt.sy}) translate(${-cx} ${-cy})`}>
          <g
            className={spin && !locked ? 'ug-spin' : type === 'pulsing' && !locked ? 'ug-pulse' : undefined}
            style={{
              ...box,
              animation: locked ? 'none'
                : spin ? `ug-spin ${spin}s linear infinite`
                : type === 'pulsing' ? 'ug-pulse 4s ease-in-out infinite'
                : 'none',
            }}
          >
            {(type === 'elliptical' || type === 'pulsing') && (
              <>{glowEllipse(1, 0.55)}{glowEllipse(0.65, 0.7)}{glowEllipse(0.32, 0.95)}</>
            )}

            {type === 'jets' && (
              <>
                <path d={`M ${cx} ${cy - R * 0.07} L ${cx + R * 1.45} ${cy} L ${cx} ${cy + R * 0.07} Z`} fill={`url(#${gid}-jr)`} />
                <path d={`M ${cx} ${cy - R * 0.07} L ${cx - R * 1.45} ${cy} L ${cx} ${cy + R * 0.07} Z`} fill={`url(#${gid}-jl)`} />
                <ellipse cx={cx} cy={cy} rx={R * 0.4} ry={R * 0.3} fill={`url(#${gid}-ell)`} />
              </>
            )}

            {dots.map((d, i) => (
              <circle key={i} cx={cx + d.x} cy={cy + d.y} r={d.r}
                fill={pal.dots[d.k % pal.dots.length]} opacity={d.o} />
            ))}

            {bar && <ellipse cx={cx} cy={cy} rx={Lb * 1.15} ry={R * 0.09} fill={`url(#${gid}-core)`} />}

            {type === 'colliding' ? (
              <>
                <circle cx={cx - R * 0.36} cy={cy - R * 0.06} r={R * 0.2} fill={`url(#${gid}-core)`} />
                <circle cx={cx + R * 0.36} cy={cy + R * 0.08} r={R * 0.2} fill={`url(#${gid}-core)`} />
              </>
            ) : type === 'ring' ? (
              <circle cx={cx} cy={cy} r={R * 0.16} fill={`url(#${gid}-core)`} />
            ) : type === 'elliptical' || type === 'pulsing' || type === 'jets' ? null : (
              <circle cx={cx} cy={cy} r={R * 0.4} fill={`url(#${gid}-core)`} />
            )}
          </g>
        </g>
      </g>

      {locked && (
        <g>
          <circle cx={cx + R * 0.72} cy={cy - R * 0.62} r={1.7} fill="#0F1120" stroke="#6B7190" strokeWidth="0.3" />
          <text x={cx + R * 0.72} y={cy - R * 0.62 + 0.1} textAnchor="middle" dominantBaseline="middle" fontSize="2">🔒</text>
        </g>
      )}

      {/* Name label — outlined so it stays readable over the star field */}
      <text x={cx} y={cy + R + 3.2} textAnchor="middle" fontSize="3"
        fill={locked ? '#9AA1C2' : '#E8EEFF'} fontFamily="JetBrains Mono, monospace"
        stroke="#0B1026" strokeWidth="0.7" paintOrder="stroke" strokeLinejoin="round">
        {name}
      </text>
    </g>
  )
}
