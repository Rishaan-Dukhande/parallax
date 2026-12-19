'use client'

import { useRef, useEffect, useState } from 'react'

// ── Seeded PRNG ──────────────────────────────────────────────────────────────
// mulberry32 — a fast, deterministic 32-bit PRNG seeded to a fixed value.
// We intentionally avoid Math.random() so that star positions are identical on
// every render, and match between server (SSR) and browser — no hydration mismatch.
function mulberry32(seed: number) {
  return function next(): number {
    seed |= 0
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── Star data ────────────────────────────────────────────────────────────────

interface Star {
  x: number         // 0–100 (percentage)
  y: number         // 0–100 (percentage)
  size: number      // px
  opacity: number
  layer: 0 | 1 | 2  // 0 = far (tiny/dim)  1 = mid  2 = near (bigger/brighter)
  twinkle: boolean
  twinkleDuration: number  // seconds
  twinkleDelay: number     // seconds — negative means already mid-cycle at load
  color: string
}

// Three depth layers: far has the most stars, near the fewest.
const LAYER_CFG = [
  { count: 90, sizeRange: [0.5, 1.0] as [number, number], opacityRange: [0.15, 0.35] as [number, number] },
  { count: 60, sizeRange: [1.0, 1.5] as [number, number], opacityRange: [0.30, 0.55] as [number, number] },
  { count: 30, sizeRange: [1.5, 2.5] as [number, number], opacityRange: [0.50, 0.90] as [number, number] },
]

// Generated once at module level — deterministic because of the seeded PRNG.
const STARS: Star[] = (() => {
  const rng = mulberry32(0xDEADBEEF)
  const stars: Star[] = []
  for (let layer = 0; layer < 3; layer++) {
    const { count, sizeRange, opacityRange } = LAYER_CFG[layer]
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rng() * 100,
        y: rng() * 100,
        size: sizeRange[0] + rng() * (sizeRange[1] - sizeRange[0]),
        opacity: opacityRange[0] + rng() * (opacityRange[1] - opacityRange[0]),
        layer: layer as 0 | 1 | 2,
        twinkle: rng() < 0.20,       // ~20% of stars twinkle
        twinkleDuration: 2 + rng() * 3,
        twinkleDelay: -(rng() * 5),  // negative delays stagger start phases
        color: rng() > 0.60 ? '#B8D4FF' : '#FFFFFF',
      })
    }
  }
  return stars
})()

// ── Parallax config ──────────────────────────────────────────────────────────
// How many pixels each layer shifts per unit of normalised mouse offset [-1, 1].
// Near layer shifts most — that's what creates the depth illusion.
// This effect is called parallax, the same as the app's name.
const PARALLAX_PX: [number, number, number] = [2, 5, 10]

// ── Component ────────────────────────────────────────────────────────────────

export default function StarField() {
  const containerRef = useRef<HTMLDivElement>(null)
  const layersRef = useRef<(HTMLDivElement | null)[]>([null, null, null])
  const targetRef = useRef({ x: 0, y: 0 })
  const currentRef = useRef({ x: 0, y: 0 })
  const rafRef = useRef(0)
  const reducedMotionRef = useRef(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  // Detect OS-level animation preference.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotionRef.current = mq.matches
    setReducedMotion(mq.matches)
    const handler = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches
      setReducedMotion(e.matches)
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // Listen for mouse movement on the parent (the galaxy canvas div).
  // pointer-events: none on StarField means the parent receives the events.
  useEffect(() => {
    const parent = containerRef.current?.parentElement
    if (!parent) return

    function onMouseMove(e: MouseEvent) {
      if (reducedMotionRef.current) return
      const rect = parent!.getBoundingClientRect()
      // Normalise pointer to [-1, 1] from the container centre.
      targetRef.current = {
        x: (e.clientX - rect.left) / rect.width  * 2 - 1,
        y: (e.clientY - rect.top)  / rect.height * 2 - 1,
      }
    }

    function onMouseLeave() {
      targetRef.current = { x: 0, y: 0 }
    }

    parent.addEventListener('mousemove', onMouseMove)
    parent.addEventListener('mouseleave', onMouseLeave)
    return () => {
      parent.removeEventListener('mousemove', onMouseMove)
      parent.removeEventListener('mouseleave', onMouseLeave)
    }
  }, [])

  // Smooth easing loop — mutates layer DOM nodes directly to avoid React re-renders
  // on every animation frame.
  useEffect(() => {
    if (reducedMotion) {
      for (const el of layersRef.current) {
        if (el) el.style.transform = 'translate(0px,0px)'
      }
      return
    }

    function tick() {
      const ease = 0.06
      currentRef.current.x += (targetRef.current.x - currentRef.current.x) * ease
      currentRef.current.y += (targetRef.current.y - currentRef.current.y) * ease

      for (let i = 0; i < 3; i++) {
        const el = layersRef.current[i]
        if (!el) continue
        const shift = PARALLAX_PX[i]
        const dx = (-currentRef.current.x * shift).toFixed(2)
        const dy = (-currentRef.current.y * shift).toFixed(2)
        el.style.transform = `translate(${dx}px,${dy}px)`
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [reducedMotion])

  return (
    <div
      ref={containerRef}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
    >
      {/* Disable twinkle CSS animations when the user prefers reduced motion */}
      <style>{`
        @media (prefers-reduced-motion: reduce) { .sf-star { animation: none !important; } }
      `}</style>

      {/* 2–3 faint nebula radial glows: purple + teal at 8–12% opacity */}
      <div style={{
        position: 'absolute',
        inset: 0,
        background: [
          'radial-gradient(ellipse 55% 40% at 25% 35%, rgba(124,58,237,0.10) 0%, transparent 100%)',
          'radial-gradient(ellipse 40% 50% at 75% 60%, rgba(20,184,166,0.08) 0%, transparent 100%)',
          'radial-gradient(ellipse 35% 30% at 60% 18%, rgba(124,58,237,0.09) 0%, transparent 100%)',
        ].join(', '),
      }} />

      {/* Three depth layers — far is barely-there, near is vivid */}
      {([0, 1, 2] as const).map(layer => (
        <div
          key={layer}
          ref={el => { layersRef.current[layer] = el }}
          style={{ position: 'absolute', inset: 0, willChange: 'transform' }}
        >
          {STARS.filter(s => s.layer === layer).map((star, i) => (
            <div
              key={i}
              className="sf-star"
              style={{
                position: 'absolute',
                left: `${star.x}%`,
                top: `${star.y}%`,
                width: `${star.size}px`,
                height: `${star.size}px`,
                borderRadius: '50%',
                background: star.color,
                opacity: star.opacity,
                animation: star.twinkle
                  ? `twinkle ${star.twinkleDuration}s ease-in-out infinite`
                  : 'none',
                animationDelay: star.twinkle ? `${star.twinkleDelay}s` : undefined,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
