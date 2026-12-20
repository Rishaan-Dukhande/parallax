'use client'
import React, { useMemo } from 'react'
import type { EmblemType } from '@/lib/explorers'
import { getLook, type BodyType } from '@/lib/celestial'
import { mulberry32 } from '@/lib/seededRandom'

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
// Mix a hex colour toward a grey — used to desaturate locked bodies.
function toGrey(hex: string, t = 0.8): string {
  const c = hexComponents(hex)
  if (!c) return hex
  const g = 74
  return `rgb(${c.map(v => Math.round(v + (g - v) * t)).join(',')})`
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

const STAR_TYPES: BodyType[] = ['red-dwarf', 'yellow-star', 'blue-star', 'pulsar']

interface CelestialBodyProps {
  lessonId: number
  cx: number
  cy: number
  r: number
  color: string          // hex e.g. '#00F0FF' — used for the emblem and bridge tag only
  state: PlanetState
  stars: number          // 0–3 earned stars → number of moons
  index: number          // position in list; drives float stagger
  lessonName: string
  isIntermediate?: boolean
  isCenter?: boolean
  emblem?: EmblemType
}

// Keyframes and hover rules live here so the component is self-contained.
// Hover works through the parent node <g class="cb-node"> so the large
// transparent hit area triggers it too.
const CSS = `
  .cb-outer { transition: transform 0.15s ease; }
  .cb-node:hover .cb-live { transform: scale(1.12); }
  .cb-atm { opacity: 0.6; transition: opacity 0.15s ease; }
  .cb-node:hover .cb-atm { opacity: 1; }
  .cb-label { opacity: 0; transition: opacity 0.15s ease; pointer-events: none; }
  .cb-locked .cb-label { opacity: 0.45; }
  .cb-node:hover .cb-label { opacity: 1; }
  @keyframes cb-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
  @keyframes cb-orbit { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  @keyframes cb-halo { 0%,100% { opacity: 0.35; transform: scale(0.94); } 50% { opacity: 1; transform: scale(1.06); } }
  @keyframes cb-twinkle { 0%,100% { opacity: 0.25; } 50% { opacity: 0.95; } }
  @media (prefers-reduced-motion: reduce) {
    .cb-float, .cb-halo, .cb-moon, .cb-spike, .cb-beam { animation: none !important; }
    .cb-outer, .cb-atm, .cb-label { transition: none !important; }
    .cb-node:hover .cb-live { transform: none; }
  }
`

export default function CelestialBody({
  lessonId, cx, cy, r, color, state, stars, index,
  lessonName, isIntermediate = false, isCenter = false, emblem,
}: CelestialBodyProps) {
  const isLocked = state === 'locked'
  const look = useMemo(() => getLook(lessonId), [lessonId])
  const isStar = STAR_TYPES.includes(look.type)
  const isComet = look.type === 'comet'
  const isPlanet = !isStar && !isComet

  // Every gradient / filter / clip id is unique per body via the lesson id.
  const id = (n: string) => `cb${lessonId}-${n}`
  const ref = (n: string) => `url(#${id(n)})`

  const origin = `${cx}px ${cy}px`
  const box = { transformBox: 'view-box', transformOrigin: origin } as React.CSSProperties

  // Locked bodies are desaturated and sit almost entirely in shadow.
  const tone = (c: string) => (isLocked ? toGrey(c) : c)
  const c1 = tone(look.c1), c2 = tone(look.c2)

  // Surface details are generated once per lesson from its seeded PRNG.
  const detail = useMemo(() => {
    const rng = mulberry32(look.seed * 31 + 7)
    const craters = Array.from({ length: 6 }, () => {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * 0.7
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, s: 0.12 + rng() * 0.12 }
    })
    const bandCount = 4 + Math.floor(rng() * 3)           // 4–6 bands
    const weights = Array.from({ length: bandCount }, () => 0.6 + rng() * 0.8)
    const total = weights.reduce((a, b) => a + b, 0)
    let acc = 0
    const bands = weights.map((w, i) => {
      const h = (w / total) * 2
      const y = -1 + acc
      acc += h
      return { y, h, ci: i % 5 }
    })
    return { craters, bands }
  }, [look.seed])

  // Comet tail points away from the constellation centre (50, 50).
  let dx = cx - 50, dy = cy - 50
  const dl = Math.hypot(dx, dy)
  if (dl < 1) { dx = 1; dy = -0.35 }
  else { dx /= dl; dy /= dl }

  const moonCount = Math.min(Math.max(0, stars), 3)
  const orbitR = r * 2.0
  const moonR = r * 0.18
  const floatDelay = `${((index * 0.6) % 3.6).toFixed(1)}s`
  const showHalo = state === 'active' || state === 'newly-unlocked'

  const hi = lighten(look.c1, 0.45)

  // ── Planet pieces ──
  const planetBody = (() => {
    const t = look.type
    return (
      <>
        <defs>
          <clipPath id={id('clip')}><circle cx={cx} cy={cy} r={r} /></clipPath>
          <radialGradient id={id('base')} cx="35%" cy="30%" r="70%" fx="35%" fy="30%">
            <stop offset="0%" stopColor={isLocked ? toGrey(lighten(look.c1, 0.35)) : lighten(look.c1, t === 'lava' ? 0.2 : 0.45)} />
            <stop offset="55%" stopColor={c1} />
            <stop offset="100%" stopColor={isLocked ? '#0A0B14' : darken(look.c1, 0.6)} />
          </radialGradient>
          {/* Night side: dark toward the lower right, leaving a visible terminator */}
          <radialGradient id={id('night')} cx="75%" cy="75%" r="75%" fx="75%" fy="75%">
            <stop offset="0%" stopColor="rgba(0,0,0,0.7)" />
            <stop offset="55%" stopColor="rgba(0,0,0,0.45)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <radialGradient id={id('atm')} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={hi} stopOpacity="0" />
            <stop offset="78%" stopColor={hi} stopOpacity="0" />
            <stop offset="87%" stopColor={hi} stopOpacity="0.55" />
            <stop offset="100%" stopColor={hi} stopOpacity="0" />
          </radialGradient>
          {t === 'ocean' && (
            <filter id={id('cloud')}>
              <feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves="3" seed={look.seed} />
              <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.4 -0.9" />
            </filter>
          )}
          {t === 'ice' && (
            <filter id={id('streak')}>
              <feTurbulence type="fractalNoise" baseFrequency="0.12 0.6" numOctaves="2" seed={look.seed} />
              <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2 -0.8" />
            </filter>
          )}
          {t === 'lava' && (
            <filter id={id('cracks')}>
              <feTurbulence type="fractalNoise" baseFrequency="0.24" numOctaves="2" seed={look.seed} />
              {/* colour = orange, alpha = noise value, then keep only a thin band around mid-values → glowing cracks */}
              <feColorMatrix values={`0 0 0 0 1  0 0 0 0 0.42  0 0 0 0 0.1  1 0 0 0 0`} />
              <feComponentTransfer>
                <feFuncA type="table" tableValues="0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0" />
              </feComponentTransfer>
            </filter>
          )}
        </defs>

        {/* Atmosphere rim — outside the clip, soft glow in the planet's colour */}
        <circle className="cb-atm" cx={cx} cy={cy} r={r * 1.2} fill={ref('atm')} style={isLocked ? { opacity: 0.12 } : undefined} />

        {/* Ringed: back half of the ring, behind the planet */}
        {t === 'ringed' && (
          <g transform={`rotate(-20 ${cx} ${cy})`}>
            <path d={`M ${cx - r * 1.75} ${cy} A ${r * 1.75} ${r * 0.5} 0 0 1 ${cx + r * 1.75} ${cy}`}
              fill="none" stroke={tone(look.ring)} strokeWidth={r * 0.32} strokeOpacity={isLocked ? 0.2 : 0.4} />
          </g>
        )}

        <g clipPath={ref('clip')}>
          <circle cx={cx} cy={cy} r={r} fill={ref('base')} />

          {t === 'rocky' && detail.craters.map((c, i) => {
            const x = cx + c.x * r, y = cy + c.y * r, cr = c.s * r
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={cr} fill={c2} fillOpacity="0.55" />
                <path d={`M ${x - cr} ${y} A ${cr} ${cr} 0 0 0 ${x + cr} ${y}`}
                  fill="none" stroke={lighten(look.c1, 0.55)} strokeOpacity="0.6" strokeWidth={cr * 0.22} />
              </g>
            )
          })}

          {t === 'ocean' && (
            <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} filter={ref('cloud')} opacity="0.35" />
          )}
          {t === 'ice' && (
            <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} filter={ref('streak')} opacity="0.3" />
          )}
          {t === 'lava' && (
            <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} filter={ref('cracks')} opacity="0.95" />
          )}
          {(t === 'gas' || t === 'ringed') && detail.bands.map((b, i) => (
            <rect key={i} x={cx - r} y={cy + b.y * r} width={r * 2} height={b.h * r}
              fill={tone(look.bands[b.ci])} fillOpacity="0.8" />
          ))}

          {/* Night side overlay (~75%) */}
          <circle cx={cx} cy={cy} r={r} fill={ref('night')} opacity="0.75" />
          {/* Locked: nearly all in shadow */}
          {isLocked && <circle cx={cx} cy={cy} r={r} fill="rgba(3,4,12,0.68)" />}

          {emblem && !isLocked && isPlanet && (
            <g opacity="0.55"><PlanetEmblem cx={cx} cy={cy} r={r} emblem={emblem} color="#FFFFFF" /></g>
          )}
        </g>

        {/* Ringed: front half of the ring, in front of the planet */}
        {t === 'ringed' && (
          <g transform={`rotate(-20 ${cx} ${cy})`}>
            <path d={`M ${cx + r * 1.75} ${cy} A ${r * 1.75} ${r * 0.5} 0 0 1 ${cx - r * 1.75} ${cy}`}
              fill="none" stroke={tone(look.ring)} strokeWidth={r * 0.32} strokeOpacity={isLocked ? 0.3 : 0.65} />
          </g>
        )}
      </>
    )
  })()

  // ── Star pieces ──
  const starBody = (() => {
    const L = r * 2.4
    const spike = (x1: number, y1: number, x2: number, y2: number) => (
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#FFFFFF" strokeWidth={r * 0.05} strokeLinecap="round" />
    )
    const beamW = r * 0.09, beamL = r * 3.4
    return (
      <>
        <defs>
          <radialGradient id={id('corona')}>
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="22%" stopColor="#FFFFFF" />
            <stop offset="42%" stopColor={c1} stopOpacity="0.9" />
            <stop offset="100%" stopColor={c1} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('core')}>
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="70%" stopColor={isLocked ? c2 : '#FFFFFF'} />
            <stop offset="100%" stopColor={c2} />
          </radialGradient>
        </defs>

        {look.type === 'pulsar' && !isLocked && (
          <g className="cb-beam" style={{ ...box, animation: 'cb-orbit 3s linear infinite' }} opacity="0.85">
            <path d={`M ${cx} ${cy - beamW} L ${cx + beamL} ${cy} L ${cx} ${cy + beamW} Z`} fill={c1} fillOpacity="0.9" />
            <path d={`M ${cx} ${cy - beamW} L ${cx - beamL} ${cy} L ${cx} ${cy + beamW} Z`} fill={c1} fillOpacity="0.9" />
          </g>
        )}

        <circle className="cb-atm" cx={cx} cy={cy} r={r * 1.9} fill={ref('corona')}
          style={isLocked ? { opacity: 0.2 } : undefined} />

        {/* Diffraction spikes, the two pairs twinkle out of phase */}
        {!isLocked && (
          <>
            <g className="cb-spike" style={{ animation: 'cb-twinkle 3.2s ease-in-out infinite', animationDelay: `-${(index % 4) * 0.7}s` }}>
              {spike(cx - L, cy, cx + L, cy)}{spike(cx, cy - L, cx, cy + L)}
            </g>
            <g className="cb-spike" style={{ animation: 'cb-twinkle 3.2s ease-in-out infinite', animationDelay: `-${1.6 + (index % 4) * 0.7}s`, transformBox: 'view-box', transformOrigin: origin }} transform={`rotate(45 ${cx} ${cy})`}>
              {spike(cx - L * 0.6, cy, cx + L * 0.6, cy)}{spike(cx, cy - L * 0.6, cx, cy + L * 0.6)}
            </g>
          </>
        )}

        <circle cx={cx} cy={cy} r={r * 0.55} fill={ref('core')} />
        {isLocked && <circle cx={cx} cy={cy} r={r * 0.6} fill="rgba(3,4,12,0.68)" />}
      </>
    )
  })()

  // ── Comet ──
  const cometBody = (() => {
    const px = -dy, py = dx
    const w = r * 0.45, Lt = r * 3.6
    const tx = cx + dx * Lt, ty = cy + dy * Lt
    const mx = cx + dx * Lt * 0.55, my = cy + dy * Lt * 0.55
    const tail = (wd: number) =>
      `M ${cx + px * wd} ${cy + py * wd} Q ${mx + px * wd * 0.9} ${my + py * wd * 0.9} ${tx} ${ty} Q ${mx - px * wd * 0.9} ${my - py * wd * 0.9} ${cx - px * wd} ${cy - py * wd} Z`
    return (
      <>
        <defs>
          <linearGradient id={id('tail')} gradientUnits="userSpaceOnUse" x1={cx} y1={cy} x2={tx} y2={ty}>
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
            <stop offset="100%" stopColor={c1} stopOpacity="0" />
          </linearGradient>
          <radialGradient id={id('coma')}>
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
            <stop offset="100%" stopColor={c1} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('nuc')} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={c2} />
          </radialGradient>
        </defs>
        <path d={tail(w * 1.8)} fill={ref('tail')} opacity="0.35" />
        <path d={tail(w)} fill={ref('tail')} />
        <circle className="cb-atm" cx={cx} cy={cy} r={r * 0.95} fill={ref('coma')} style={isLocked ? { opacity: 0.2 } : undefined} />
        <circle cx={cx} cy={cy} r={r * 0.38} fill={ref('nuc')} />
        {isLocked && <circle cx={cx} cy={cy} r={r * 0.4} fill="rgba(3,4,12,0.68)" />}
      </>
    )
  })()

  return (
    <>
      <style>{CSS}</style>
      <defs>
        <radialGradient id={id('halo')}>
          <stop offset="50%" stopColor={hi} stopOpacity="0" />
          <stop offset="75%" stopColor={hi} stopOpacity="0.4" />
          <stop offset="100%" stopColor={hi} stopOpacity="0" />
        </radialGradient>
      </defs>

      <g className={`cb-outer ${isLocked ? 'cb-locked' : 'cb-live'}`} style={box}>
        <g className={isLocked ? undefined : 'cb-float'}
          style={isLocked ? undefined : { animation: 'cb-float 4s ease-in-out infinite', animationDelay: floatDelay }}>

          {/* Current / next: soft pulsing halo + small marker */}
          {showHalo && (
            <>
              <circle className="cb-halo" cx={cx} cy={cy} r={r * 2.1} fill={ref('halo')}
                style={{ ...box, animation: 'cb-halo 2.4s ease-in-out infinite' }} />
              <path d={`M ${cx - r * 0.3} ${cy - r * 2.05} L ${cx + r * 0.3} ${cy - r * 2.05} L ${cx} ${cy - r * 1.6} Z`}
                fill="#FFF3C9" fillOpacity="0.9" />
            </>
          )}

          {isCenter && !isLocked && (
            <circle cx={cx} cy={cy} r={r * 1.35} fill="none" stroke="#FFFFFF" strokeWidth="0.15" strokeOpacity="0.15" />
          )}

          {isPlanet ? planetBody : isStar ? starBody : cometBody}

          {/* Lock badge */}
          {isLocked && (
            <g>
              <circle cx={cx + r * 0.85} cy={cy - r * 0.85} r={r * 0.4} fill="#0F1120" stroke="#3D4266" strokeWidth="0.2" />
              <text x={cx + r * 0.85} y={cy - r * 0.82} textAnchor="middle" dominantBaseline="middle" fontSize={r * 0.45}>🔒</text>
            </g>
          )}

          {/* Moons — one pale-grey moon per earned star. Negative delays space them
              evenly around the orbit and mean they are already moving on first paint. */}
          {Array.from({ length: moonCount }, (_, i) => (
            <g key={i} className="cb-moon" style={{
              ...box,
              transform: `rotate(${(i * 360) / moonCount}deg)`,   // static fallback (reduced motion)
              animation: 'cb-orbit 9s linear infinite',
              animationDelay: `-${((i * 9) / moonCount).toFixed(2)}s`,
            }}>
              <circle cx={cx + orbitR} cy={cy} r={moonR} fill="#C9CCD6" fillOpacity="0.92" />
            </g>
          ))}
        </g>

        {/* Label — hidden by default, shown on hover. */}
        <text x={cx} y={cy + r + (isCenter ? 4 : 3) + 2}
          textAnchor="middle" fontSize="2.6"
          fill={isLocked ? '#3D4266' : '#E8EEFF'}
          fontFamily="JetBrains Mono, monospace" className="cb-label">
          {lessonName}
        </text>

        {isIntermediate && !isLocked && (
          <text x={cx} y={cy + r + 8} textAnchor="middle" fontSize="2"
            fill={color} fontFamily="JetBrains Mono, monospace">
            [ BRIDGE ]
          </text>
        )}
      </g>
    </>
  )
}
