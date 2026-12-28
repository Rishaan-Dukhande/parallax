'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { ExplorerCard, ExplorerEntry } from '@/lib/explorers'
import { useCurrentReadout, useProjectileSim, fmt } from './ProjectileSimContext'

// ── Cards ───────────────────────────────────────────────────────────────────

const GRAY = '#6B7280'

function CardTitle({ children }: { children: ReactNode }) {
  return <h2 style={{ margin: '0 0 12px', fontSize: 18, fontWeight: 650, letterSpacing: 0 }}>{children}</h2>
}

function StoryCard({ card }: { card: Extract<ExplorerCard, { kind: 'story' }> }) {
  return (
    <>
      <CardTitle>{card.title}</CardTitle>
      <p style={{ margin: 0, fontSize: 16, lineHeight: 1.55 }}>{card.body}</p>
      {card.question && (
        <p style={{ margin: '16px 0 0', fontSize: 16, lineHeight: 1.5, fontWeight: 600 }}>{card.question}</p>
      )}
    </>
  )
}

function ReadoutCard({ card }: { card: Extract<ExplorerCard, { kind: 'readout' }> }) {
  const r = useCurrentReadout()
  return (
    <>
      <CardTitle>{card.title}</CardTitle>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: GRAY }}>{card.intro}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {card.rows.map(row => (
          <div key={row.key}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{row.label}</span>
              <span className="ex-mono" style={{ fontSize: 15, fontWeight: 600 }}>
                {fmt(r[row.key], row.key === 't' ? 2 : 1)} <span style={{ color: GRAY, fontWeight: 400 }}>{row.unit}</span>
              </span>
            </div>
            <div style={{ fontSize: 13, color: GRAY, lineHeight: 1.4 }}>{row.note}</div>
          </div>
        ))}
      </div>
    </>
  )
}

function MathLine({ label, plug, result }: { label: string; plug: string; result: string }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.7)', borderRadius: 14, padding: '10px 12px' }}>
      <div style={{ fontSize: 14, fontWeight: 600 }}>{label}</div>
      <div className="ex-mono" style={{ fontSize: 13, color: GRAY, marginTop: 4, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{plug}</div>
      <div className="ex-mono" style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{result}</div>
    </div>
  )
}

function MathCard({ card }: { card: Extract<ExplorerCard, { kind: 'math' }> }) {
  const { params } = useProjectileSim()
  const { t } = useCurrentReadout()
  const rad = params.angleDeg * (Math.PI / 180)
  const v0x = params.v0 * Math.cos(rad)
  const v0y = params.v0 * Math.sin(rad)
  const x = v0x * t
  const y = params.h0 + v0y * t - 0.5 * params.g * t * t
  return (
    <>
      <CardTitle>{card.title}</CardTitle>
      <p style={{ margin: '0 0 12px', fontSize: 14, color: GRAY }}>
        {card.intro} <span className="ex-mono">t = {fmt(t, 2)} s</span>
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <MathLine
          label="x = v₀ₓ · t"
          plug={`v₀ₓ = ${fmt(params.v0)} · cos ${fmt(params.angleDeg, 0)}° = ${fmt(v0x)}\nx = ${fmt(v0x)} × ${fmt(t, 2)}`}
          result={`x = ${fmt(x)} m`}
        />
        <MathLine
          label="y = h₀ + v₀ᵧ · t − ½gt²"
          plug={`v₀ᵧ = ${fmt(params.v0)} · sin ${fmt(params.angleDeg, 0)}° = ${fmt(v0y)}\ny = ${fmt(params.h0)} + ${fmt(v0y)}×${fmt(t, 2)} − ½×${fmt(params.g)}×${fmt(t, 2)}²`}
          result={`y = ${fmt(y)} m`}
        />
      </div>
    </>
  )
}

function ChallengesCard({ card }: { card: Extract<ExplorerCard, { kind: 'challenges' }> }) {
  return (
    <>
      <CardTitle>{card.title}</CardTitle>
      <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {card.items.map((item, i) => (
          <li key={item.title} style={{ display: 'flex', gap: 12 }}>
            <span
              aria-hidden
              style={{
                flexShrink: 0, width: 26, height: 26, borderRadius: 13, background: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600,
              }}
            >
              {i + 1}
            </span>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{item.title}</div>
              <div style={{ fontSize: 14, color: GRAY, lineHeight: 1.45 }}>{item.hint}</div>
            </div>
          </li>
        ))}
      </ol>
    </>
  )
}

function CardBody({ card }: { card: ExplorerCard }) {
  switch (card.kind) {
    case 'story':      return <StoryCard card={card} />
    case 'readout':    return <ReadoutCard card={card} />
    case 'math':       return <MathCard card={card} />
    case 'challenges': return <ChallengesCard card={card} />
  }
}

// ── Card deck: one card at a time, arrows / swipe / keyboard / dots ─────────

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d={dir === 'left' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CardDeck({ cards }: { cards: ExplorerCard[] }) {
  const [index, setIndex] = useState(0)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const last = cards.length - 1

  const go = useCallback((delta: number) => {
    setIndex(i => Math.min(last, Math.max(0, i + delta)))
  }, [last])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft')  go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  const card = cards[index]
  const arrowStyle = (disabled: boolean) => ({
    width: 36, height: 36, borderRadius: 18, background: '#fff', border: '1px solid #E5E7EB',
    boxShadow: '0 2px 8px rgba(0,0,0,0.06)', color: '#111827', opacity: disabled ? 0.35 : 1,
    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0 }}>
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Lesson cards"
        onTouchStart={e => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={e => {
          const s = touchStart.current
          touchStart.current = null
          if (!s) return
          const dx = e.changedTouches[0].clientX - s.x
          const dy = e.changedTouches[0].clientY - s.y
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1)
        }}
        style={{ background: '#E8EDF5', borderRadius: 24, padding: 24, overflowY: 'auto', minHeight: 0, touchAction: 'pan-y' }}
      >
        <div key={card.id} className="ex-card-in" aria-live="polite">
          <CardBody card={card} />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <button className="ex-btn ex-lift" aria-label="Previous card" disabled={index === 0} onClick={() => go(-1)} style={arrowStyle(index === 0)}>
          <Chevron dir="left" />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {cards.map((c, i) => (
            <button
              key={c.id}
              className="ex-btn"
              aria-label={`${c.title} (${i + 1} of ${cards.length})`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              style={{ padding: 6, background: 'transparent', border: 'none', borderRadius: 12, display: 'flex' }}
            >
              <span
                style={{ width: 8, height: 8, borderRadius: 4, background: i === index ? '#111827' : '#D1D5DB', transition: 'background-color 150ms ease' }}
              />
            </button>
          ))}
        </div>
        <button className="ex-btn ex-lift" aria-label="Next card" disabled={index === last} onClick={() => go(1)} style={arrowStyle(index === last)}>
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  )
}

// ── Panel ───────────────────────────────────────────────────────────────────

interface Props {
  explorer: ExplorerEntry
  unitId: number
  lessonNum: number
  stars: number
  onStart: () => void
}

export default function ExplorerPanel({ explorer, unitId, lessonNum, stars, onStart }: Props) {
  return (
    <aside className="ex-panel">
      <header>
        <div style={{ fontSize: 14, color: GRAY }}>Lesson {unitId}.{lessonNum}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
          <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700 }}>{explorer.title}</h1>
          <div role="img" aria-label={`${stars} of 3 stars`} style={{ display: 'flex', gap: 2, fontSize: 20 }}>
            {[1, 2, 3].map(n => (
              <span key={n} aria-hidden style={{ color: n <= stars ? '#F5A524' : '#D1D5DB' }}>★</span>
            ))}
          </div>
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {explorer.cards?.length ? <CardDeck cards={explorer.cards} /> : null}
      </div>

      <button
        className="ex-btn ex-dark ex-lift"
        onClick={onStart}
        style={{
          width: '100%', height: 52, borderRadius: 16, border: 'none',
          background: '#111827', color: '#fff', fontSize: 16, fontWeight: 600, flexShrink: 0,
        }}
      >
        Start the lesson →
      </button>
    </aside>
  )
}
