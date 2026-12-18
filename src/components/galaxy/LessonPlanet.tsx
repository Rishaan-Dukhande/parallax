'use client'
import React from 'react'
import type { EmblemType } from '@/lib/explorers'

// SMIL orbit animation is disabled when the user prefers reduced motion.
// We check once at module load (SSR-safe: defaults false on the server).
const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ── Colour helpers ──────────────────────────────────────────────────────────
function hexComponents(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null
}
function lighten(hex: string, t = 0.5): string {
  const c = hexComponents(hex)
  if (!c) return hex
  return `rgb(${c.map(v => Math.round(v + (255 - v) * t)).join(',')})`
}
function darken(hex: string, t = 0.55): string {
  const c = hexComponents(hex)
  if (!c) return hex
  return `rgb(${c.map(v => Math.round(v * (1 - t))).join(',')})`
}

// ── Emblem glyphs ───────────────────────────────────────────────────────────
// All coordinates are relative to (cx, cy); sizes proportional to r.
function PlanetEmblem({
  cx, cy, r, emblem, color,
}: { cx: number; cy: number; r: number; emblem: EmblemType; color: string }) {
  const s = r * 0.38
  switch (emblem) {
    case 'trail': {
      // Three dots along a rising arc — "What is Motion?"
      return (
        <g fill={color} fillOpacity="0.9">
          <circle cx={cx - s * 0.9} cy={cy + s * 0.3} r={r * 0.08} />
          <circle cx={cx}           cy={cy}            r={r * 0.1}  />
          <circle cx={cx + s * 0.9} cy={cy - s * 0.3} r={r * 0.12} />
        </g>
      )
    }
    case 'arrows': {
      // Two stacked arrows → "Velocity vs Speed"
      const aw = s * 1.1, ah = s * 0.28
      return (
        <g stroke={color} strokeWidth={r * 0.07} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <line x1={cx - aw} y1={cy - ah} x2={cx + aw * 0.5} y2={cy - ah} />
          <polyline points={`${cx + aw * 0.2},${cy - ah - ah * 0.6} ${cx + aw * 0.5},${cy - ah} ${cx + aw * 0.2},${cy - ah + ah * 0.6}`} />
          <line x1={cx - aw * 0.4} y1={cy + ah} x2={cx + aw} y2={cy + ah} />
          <polyline points={`${cx + aw * 0.65},${cy + ah - ah * 0.6} ${cx + aw},${cy + ah} ${cx + aw * 0.65},${cy + ah + ah * 0.6}`} />
        </g>
      )
    }
    case 'speedlines': {
      // 6 radial lines from centre — "Acceleration"
      const dirs: [number, number][] = [
        [-1, -0.5], [0, -1], [1, -0.5],
        [1, 0.5],   [0, 1],  [-1, 0.5],
      ]
      return (
        <g stroke={color} strokeWidth={r * 0.07} strokeLinecap="round" strokeOpacity="0.9">
          {dirs.map(([dx, dy], i) => (
            <line key={i}
              x1={cx + dx * s * 0.28} y1={cy + dy * s * 0.28}
              x2={cx + dx * s * 0.85} y2={cy + dy * s * 0.85}
            />
          ))}
        </g>
      )
    }
    case 'equations': {
      // "=" symbol — "Kinematic Equations"
      return (
        <g stroke={color} strokeWidth={r * 0.1} strokeLinecap="round">
          <line x1={cx - s * 0.55} y1={cy - s * 0.2} x2={cx + s * 0.55} y2={cy - s * 0.2} />
          <line x1={cx - s * 0.55} y1={cy + s * 0.2} x2={cx + s * 0.55} y2={cy + s * 0.2} />
        </g>
      )
    }
    case 'arc': {
      // Parabola — "Projectile Motion"
      return (
        <path
          d={`M ${cx - s * 1.1} ${cy + s * 0.5} Q ${cx} ${cy - s * 0.9} ${cx + s * 1.1} ${cy + s * 0.5}`}
          fill="none" stroke={color} strokeWidth={r * 0.08} strokeLinecap="round"
        />
      )
    }
  }
}

// ── Main component ──────────────────────────────────────────────────────────
export type PlanetState = 'locked' | 'active' | 'done' | 'newly-unlocked'

interface LessonPlanetProps {
  cx: number
  cy: number
  r: number
  color: string          // hex e.g. '#00F0FF'
  state: PlanetState
  stars: number          // 0–3 earned stars → number of moons
  index: number          // position in list; drives animation stagger
  lessonName: string
  isIntermediate?: boolean
  isCenter?: boolean
  emblem?: EmblemType
}

export default function LessonPlanet({
  cx, cy, r, color, state, stars, index,
  lessonName, isIntermediate = false, isCenter = false, emblem,
}: LessonPlanetProps) {
  const isLocked = state === 'locked'

  // Unique gradient ID per planet instance (index is unique within one zoomed unit).
  const gid = `lp-g-${index}`

  // Ring geometry — an ellipse that makes the planet look like it has a tilted ring.
  const rw = r * 1.6   // ring half-width  (horizontal radius of ellipse)
  const rh = r * 0.38  // ring half-height (vertical radius → creates tilt illusion)

  // Moon orbit geometry.
  const orbitR = r * 2.0
  const moonR  = r * 0.18
  const moonCount = Math.min(Math.max(0, stars), 3)

  // Animation stagger — spread planets across a ~3.6 s window.
  const delay = `${((index * 0.6) % 3.6).toFixed(1)}s`

  // Gradient colours — highlight at top-left simulates a light source.
  const hi  = isLocked ? '#2A2D4A' : lighten(color, 0.5)
  const mid = isLocked ? '#1A1D35' : color
  const lo  = isLocked ? '#080910' : darken(color, 0.55)

  // Outer class handles hover scale; inner handles float animation.
  const outerCls = `lesson-planet-outer ${isLocked ? 'lesson-planet-locked' : 'lesson-planet-unlocked'}`
  const innerCls = !isLocked ? 'lesson-planet-float' : undefined

  return (
    <>
      {/* Per-planet radialGradient — defs may appear anywhere inside <svg>. */}
      <defs>
        <radialGradient id={gid} cx="35%" cy="30%" r="70%" fx="35%" fy="30%">
          <stop offset="0%"   stopColor={hi} />
          <stop offset="55%"  stopColor={mid} />
          <stop offset="100%" stopColor={lo} />
        </radialGradient>
      </defs>

      {/* Outer group — hover scale (unlocked only). */}
      <g className={outerCls}>

        {/* Inner group — vertical float, staggered. */}
        <g className={innerCls} style={innerCls ? { animationDelay: delay } : undefined}>

          {/* Active / newly-unlocked: pulsing halo ring. */}
          {(state === 'active' || state === 'newly-unlocked') && (
            <circle
              cx={cx} cy={cy} r={r + r * 0.65}
              fill="none" stroke={color}
              strokeWidth="0.3" strokeOpacity="0.4"
              className="lesson-planet-pulse"
            />
          )}

          {/* Done ring — BACK half. Rendered before the planet so it appears behind it. */}
          {state === 'done' && (
            // CCW arc from (cx-rw, cy) to (cx+rw, cy) traces the top of the ellipse.
            <path
              d={`M ${cx - rw} ${cy} A ${rw} ${rh} 0 0 0 ${cx + rw} ${cy}`}
              fill="none" stroke={color}
              strokeWidth={r * 0.11} strokeOpacity="0.35"
            />
          )}

          {/* Center node: extra outer ring hint. */}
          {isCenter && !isLocked && (
            <circle
              cx={cx} cy={cy} r={r + r * 0.35}
              fill="none" stroke={color}
              strokeWidth="0.2" strokeOpacity="0.25"
            />
          )}

          {/* Planet sphere — radialGradient fill with 3-D shading. */}
          <circle
            cx={cx} cy={cy} r={r}
            fill={`url(#${gid})`}
            stroke={isLocked ? '#1A1D35' : color}
            strokeWidth={r * 0.07}
            strokeDasharray={isIntermediate ? `${r * 0.4} ${r * 0.2}` : 'none'}
            filter={!isLocked ? 'url(#glow-cyan)' : undefined}
          />

          {/* Emblem drawn on the planet face. */}
          {emblem && !isLocked && (
            <PlanetEmblem cx={cx} cy={cy} r={r} emblem={emblem} color={color} />
          )}

          {/* Lock mark on locked planets. */}
          {isLocked && (
            <text
              x={cx} y={cy + r * 0.3}
              textAnchor="middle" dominantBaseline="middle"
              fontSize={r * 0.75} fill="#3D4266"
            >
              🔒
            </text>
          )}

          {/* Done ring — FRONT half. Rendered after the planet so it appears in front. */}
          {state === 'done' && (
            // CW arc from (cx+rw, cy) to (cx-rw, cy) traces the bottom of the ellipse.
            <path
              d={`M ${cx + rw} ${cy} A ${rw} ${rh} 0 0 1 ${cx - rw} ${cy}`}
              fill="none" stroke={color}
              strokeWidth={r * 0.11} strokeOpacity="0.6"
            />
          )}

          {/* Moons — one per earned star, orbiting via SMIL animateTransform.
              Stars are evenly spaced at 0°, 120°, 240°.
              Skipped when prefers-reduced-motion is set (checked at module load). */}
          {!REDUCED_MOTION && Array.from({ length: moonCount }, (_, i) => {
            const start = i * 120
            return (
              <g key={i}>
                {/* animateTransform rotates around the planet centre (cx, cy),
                    composing correctly with the parent's CSS float translation. */}
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from={`${start} ${cx} ${cy}`}
                  to={`${start + 360} ${cx} ${cy}`}
                  dur="8s"
                  repeatCount="indefinite"
                />
                <circle
                  cx={cx + orbitR} cy={cy}
                  r={moonR}
                  fill={color} fillOpacity="0.72"
                />
              </g>
            )
          })}
        </g>

        {/* Label — hidden by default, shown on hover via .lesson-planet-label CSS. */}
        <text
          x={cx}
          y={cy + r + (isCenter ? 4 : 3) + 2}
          textAnchor="middle"
          fontSize="2.6"
          fill={isLocked ? '#3D4266' : '#E8EEFF'}
          fontFamily="JetBrains Mono, monospace"
          className="lesson-planet-label"
        >
          {lessonName}
        </text>

        {/* Bridge tag — only for intermediate lessons. */}
        {isIntermediate && !isLocked && (
          <text
            x={cx} y={cy + r + 8}
            textAnchor="middle" fontSize="2"
            fill={color} fontFamily="JetBrains Mono, monospace"
          >
            [ BRIDGE ]
          </text>
        )}
      </g>
    </>
  )
}
