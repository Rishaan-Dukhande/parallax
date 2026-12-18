'use client'
import { useRef, useState, useEffect, useCallback } from 'react'
import {
  validateParams, flightTime, positionAt, velocityAt,
  trajectory, range, maxHeight,
  type ProjectileParams,
} from '@/lib/sims/projectile'

// ── Drawing constants ───────────────────────────────────────────────────────
// ARROW_PX_PER_MS: how many screen pixels represent 1 m/s on the launch arrow.
// This is intentionally independent of the world-to-screen scale so the arrow
// stays a consistent, draggable size regardless of trajectory length.
const ARROW_PX_PER_MS = 5
const HANDLE_HIT_R = 14  // pointer capture radius in CSS pixels

// ── Pure canvas drawing ─────────────────────────────────────────────────────

function arrowHead(
  ctx: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  size: number,
  color: string,
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(to.x - size * Math.cos(angle - Math.PI / 6), to.y - size * Math.sin(angle - Math.PI / 6))
  ctx.lineTo(to.x - size * Math.cos(angle + Math.PI / 6), to.y - size * Math.sin(angle + Math.PI / 6))
  ctx.closePath()
  ctx.fill()
}

/**
 * Renders one frame onto ctx at logical size W × H.
 * Also stores the launch-point and handle screen positions into the provided
 * refs so that pointer event handlers can read them synchronously.
 */
function drawScene(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  p: ProjectileParams,
  currentT: number,
  launchSRef: React.MutableRefObject<{ x: number; y: number } | null>,
  handleSRef: React.MutableRefObject<{ x: number; y: number } | null>,
) {
  const ft  = flightTime(p)
  const rng = Math.max(range(p),     1)
  const mH  = Math.max(maxHeight(p), p.h0 + 1, 1)

  // World extents with padding so trajectory never clips the canvas edge.
  const worldW = rng * 1.15
  const worldH = mH  * 1.2

  // Canvas margins (CSS px) for axis labels.
  const ML = 52, MR = 20, MT = 24, MB = 38
  const dW = W - ML - MR
  const dH = H - MT - MB

  // ── Coordinate helpers ────────────────────────────────────────────────────
  // WHY y is negated: physics y grows upward, canvas y grows downward.
  // We pin y = 0 (ground) to the bottom of the draw area and y = worldH to
  // the top, so the projectile arc naturally arcs upward on screen.
  const toS = (wx: number, wy: number) => ({
    x: ML + (wx / worldW) * dW,
    y: H - MB - (wy / worldH) * dH,
  })

  // Store launch screen position so the pointer handler can compute
  // angle/v0 from the drag offset without needing a separate re-render.
  const launch = toS(0, p.h0)
  launchSRef.current = launch

  // ── Clear ─────────────────────────────────────────────────────────────────
  ctx.fillStyle = '#07080F'
  ctx.fillRect(0, 0, W, H)

  // ── Ground ────────────────────────────────────────────────────────────────
  const groundY = toS(0, 0).y
  ctx.fillStyle = '#0D0E1A'
  ctx.fillRect(ML, groundY, dW, MB)
  ctx.strokeStyle = '#252847'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(ML, groundY)
  ctx.lineTo(W - MR, groundY)
  ctx.stroke()

  // ── h₀ marker (dotted vertical from ground to launch if h0 > 0) ──────────
  if (p.h0 > 0.5) {
    ctx.setLineDash([2, 3])
    ctx.strokeStyle = '#252847'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(launch.x, groundY)
    ctx.lineTo(launch.x, launch.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // ── Axis labels ───────────────────────────────────────────────────────────
  ctx.font = '10px JetBrains Mono, monospace'
  ctx.fillStyle = '#3D4266'
  ctx.textAlign = 'right'
  ctx.fillText('0', ML - 4, groundY + 4)
  ctx.textAlign = 'center'
  ctx.fillText(rng.toFixed(0) + ' m', toS(rng, 0).x, groundY + 14)
  if (mH > 2) {
    ctx.textAlign = 'right'
    ctx.fillText(mH.toFixed(0) + ' m', ML - 4, toS(0, mH).y + 4)
  }

  // ── Dashed predicted trajectory ───────────────────────────────────────────
  const traj = trajectory(p, 200)
  if (traj.length > 1) {
    ctx.setLineDash([5, 5])
    ctx.strokeStyle = '#00F0FF44'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    traj.forEach((pt, i) => {
      const sp = toS(pt.x, pt.y)
      i === 0 ? ctx.moveTo(sp.x, sp.y) : ctx.lineTo(sp.x, sp.y)
    })
    ctx.stroke()
    ctx.setLineDash([])
  }

  // ── Landing marker (dotted vertical) ─────────────────────────────────────
  if (ft > 0) {
    const lx = toS(range(p), 0).x
    ctx.setLineDash([2, 3])
    ctx.strokeStyle = '#1A1D35'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(lx, MT)
    ctx.lineTo(lx, groundY)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // ── Launch arrow ──────────────────────────────────────────────────────────
  const angleRad = p.angleDeg * (Math.PI / 180)
  // Arrow tip in screen space.
  // WHY the y term is subtracted: screen y is flipped vs physics y.
  // A positive physics angle (above horizon) means the tip is higher in
  // physics space → it has LESS screen y → we subtract.
  const tip = {
    x: launch.x + Math.cos(angleRad) * p.v0 * ARROW_PX_PER_MS,
    y: launch.y - Math.sin(angleRad) * p.v0 * ARROW_PX_PER_MS,
  }
  handleSRef.current = tip  // used by pointer handler for hit-testing

  ctx.strokeStyle = '#00F0FF'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(launch.x, launch.y)
  ctx.lineTo(tip.x, tip.y)
  ctx.stroke()
  arrowHead(ctx, launch, tip, 7, '#00F0FF')

  // ── Launch point ──────────────────────────────────────────────────────────
  ctx.fillStyle = '#00F0FFAA'
  ctx.beginPath()
  ctx.arc(launch.x, launch.y, 4, 0, Math.PI * 2)
  ctx.fill()

  // ── Drag handle (outlined circle at arrow tip) ────────────────────────────
  ctx.strokeStyle = '#00F0FF'
  ctx.fillStyle = '#07080F'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(tip.x, tip.y, 5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // ── Ball at current time ──────────────────────────────────────────────────
  if (ft > 0) {
    const cT  = Math.min(currentT, ft)
    const pos = positionAt(p, cT)
    const bs  = toS(pos.x, pos.y)
    ctx.save()
    ctx.shadowColor = '#FF6B2B'
    ctx.shadowBlur  = 14
    ctx.fillStyle   = '#FF6B2B'
    ctx.beginPath()
    ctx.arc(bs.x, bs.y, 6.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // ── Live readouts (top-right) ─────────────────────────────────────────────
  const cT  = Math.min(currentT, ft)
  const pos = positionAt(p, cT)
  const vel = velocityAt(p, cT)
  ctx.font      = '11px JetBrains Mono, monospace'
  ctx.textAlign = 'right'
  ctx.fillStyle = '#6B7299'
  const lines = [
    `t  ${cT.toFixed(1)} s`,
    `x  ${pos.x.toFixed(1)} m`,
    `y  ${pos.y.toFixed(1)} m`,
    `vx ${vel.vx.toFixed(1)} m/s`,
    `vy ${vel.vy.toFixed(1)} m/s`,
  ]
  lines.forEach((ln, i) => ctx.fillText(ln, W - MR - 4, MT + 14 + i * 15))
}

// ── Editable number chip ────────────────────────────────────────────────────

function Chip({
  label, value, unit, onCommit,
}: {
  label: string
  value: number
  unit: string
  onCommit: (v: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft,   setDraft  ] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (editing) inputRef.current?.focus() }, [editing])

  const commit = () => {
    const v = parseFloat(draft)
    if (!isNaN(v)) onCommit(v)
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onFocus={e => e.currentTarget.select()}
        onKeyDown={e => {
          if (e.key === 'Enter')  { e.preventDefault(); commit() }
          if (e.key === 'Escape') { setEditing(false) }
        }}
        onBlur={commit}
        style={{
          width: 76, padding: '4px 8px',
          background: '#161830',
          border: '1px solid #00F0FF',
          borderRadius: 4,
          color: '#00F0FF',
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: 12,
          outline: 'none',
        }}
      />
    )
  }

  return (
    <button
      onClick={() => { setDraft(value.toFixed(1)); setEditing(true) }}
      style={{
        display: 'flex', alignItems: 'center', gap: 4,
        padding: '4px 10px',
        background: '#161830',
        border: '1px solid #252847',
        borderRadius: 4,
        cursor: 'pointer',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 11,
      }}
    >
      <span style={{ color: '#3D4266' }}>{label}</span>
      <span style={{ color: '#E8EEFF', fontWeight: 700 }}>{value.toFixed(1)}</span>
      <span style={{ color: '#3D4266' }}>{unit}</span>
    </button>
  )
}

// ── Main component ──────────────────────────────────────────────────────────

export default function ProjectileSim() {
  const canvasRef    = useRef<HTMLCanvasElement>(null)
  const rafRef       = useRef(0)
  const dragRef      = useRef(false)
  const launchSRef   = useRef<{ x: number; y: number } | null>(null)
  const handleSRef   = useRef<{ x: number; y: number } | null>(null)

  const [params,  setParams ] = useState<ProjectileParams>({ v0: 20, angleDeg: 45, h0: 0, g: 9.8 })
  const [t,       setT      ] = useState(0)
  const [playing, setPlaying] = useState(false)

  // Refs mirror state so RAF / pointer callbacks always read the latest values
  // without stale closures — no need to re-create the RAF loop on every render.
  const paramsRef = useRef(params)
  const tRef      = useRef(t)
  useEffect(() => { paramsRef.current = params }, [params])
  useEffect(() => { tRef.current = t },           [t])

  // ── Canvas draw ────────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = window.devicePixelRatio || 1
    const W   = canvas.offsetWidth
    const H   = canvas.offsetHeight
    if (W < 1 || H < 1) return
    // Resetting canvas.width clears the bitmap and resets the transform —
    // intentional: each draw starts from a blank slate at the right resolution.
    canvas.width  = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawScene(ctx, W, H, paramsRef.current, tRef.current, launchSRef, handleSRef)
  }, [])

  // Redraw whenever params or t change.
  useEffect(() => { draw() }, [params, t, draw])

  // Also redraw on container resize (canvas is CSS 100% × 100%).
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ro = new ResizeObserver(draw)
    ro.observe(canvas)
    return () => ro.disconnect()
  }, [draw])

  // ── RAF animation loop ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!playing) return
    let last: number | null = null

    function step(now: number) {
      if (last === null) last = now
      // Cap dt to 50 ms so a hidden/backgrounded tab doesn't jump the ball.
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const ft   = flightTime(paramsRef.current)
      const next = Math.min(tRef.current + dt, ft)
      tRef.current = next
      setT(next)
      if (next < ft) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        setPlaying(false)
      }
    }

    rafRef.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafRef.current)
  }, [playing])

  // ── Pointer events (drag-to-aim) ───────────────────────────────────────────

  function getCanvasXY(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = canvasRef.current!.getBoundingClientRect()
    return { px: e.clientX - r.left, py: e.clientY - r.top }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!handleSRef.current) return
    const { px, py } = getCanvasXY(e)
    const h = handleSRef.current
    const dist = Math.hypot(px - h.x, py - h.y)
    if (dist > HANDLE_HIT_R) return
    dragRef.current = true
    canvasRef.current!.style.cursor = 'grabbing'
    canvasRef.current!.setPointerCapture(e.pointerId)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const { px, py } = getCanvasXY(e)

    // Cursor feedback when not dragging.
    if (!dragRef.current && handleSRef.current) {
      const dist = Math.hypot(px - handleSRef.current.x, py - handleSRef.current.y)
      canvasRef.current!.style.cursor = dist <= HANDLE_HIT_R ? 'grab' : 'crosshair'
      return
    }
    if (!dragRef.current || !launchSRef.current) return

    const lx = launchSRef.current.x
    const ly = launchSRef.current.y
    const dx = px - lx
    // WHY we negate dy: screen y increases downward; physics y increases upward.
    // Dragging up in screen space (py < ly) → dy_screen < 0 → dy_physics > 0 → positive angle.
    const dy = ly - py

    const dist = Math.hypot(dx, dy)
    if (dist < 2) return  // avoid atan2(0,0) = 0 glitch at the launch point

    // Recover angle and speed from the screen-space displacement.
    // WHY divide by ARROW_PX_PER_MS: the arrow is drawn at v0 * ARROW_PX_PER_MS px,
    // so the inverse gives v0 from the dragged distance.
    const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI)
    const v0       = dist / ARROW_PX_PER_MS
    const { params: p } = validateParams({ ...paramsRef.current, v0, angleDeg })
    setParams(p)
    setT(curr => Math.min(curr, flightTime(p)))
  }

  function handlePointerUp() {
    dragRef.current = false
    if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair'
  }

  // ── Param helpers ──────────────────────────────────────────────────────────

  /** Update a param field, validate, reset sim to t = 0. */
  function updateParam(patch: Partial<ProjectileParams>) {
    cancelAnimationFrame(rafRef.current)
    setPlaying(false)
    const { params: p } = validateParams({ ...paramsRef.current, ...patch })
    setParams(p)
    tRef.current = 0
    setT(0)
  }

  function handlePlay() {
    // Restart from t = 0 if already at the end.
    if (tRef.current >= flightTime(paramsRef.current)) {
      tRef.current = 0
      setT(0)
    }
    setPlaying(true)
  }

  function handleReset() {
    cancelAnimationFrame(rafRef.current)
    setPlaying(false)
    tRef.current = 0
    setT(0)
  }

  // ── AI scenario stub ───────────────────────────────────────────────────────
  // TODO: When /api/explore/projectile/scenario is built, POST { scenario, params }
  //       and apply the returned validated ProjectileParams here.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function applyScenario(_scenario: string): void {
    // placeholder — AI route not implemented yet
  }
  void applyScenario  // silence unused-var lint until the UI is wired

  const ft = flightTime(params)

  // ── JSX ────────────────────────────────────────────────────────────────────
  return (
    <div style={{
      flex: 1,
      display: 'flex', flexDirection: 'column',
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: 8,
      overflow: 'hidden',
    }}>

      {/* Canvas — fills all remaining height */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      {/* Parameter chips */}
      <div style={{
        padding: '8px 14px',
        display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap',
        borderTop: '1px solid var(--border)',
        background: 'var(--bg-surface-hi)',
      }}>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace', marginRight: 2 }}>
          PARAMS
        </span>
        <Chip label="v₀"  value={params.v0}        unit="m/s" onCommit={v => updateParam({ v0: v })} />
        <Chip label="θ"   value={params.angleDeg}   unit="°"   onCommit={v => updateParam({ angleDeg: v })} />
        <Chip label="h₀"  value={params.h0}         unit="m"   onCommit={v => updateParam({ h0: v })} />
        <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace' }}>
          {range(params).toFixed(1)} m · {maxHeight(params).toFixed(1)} m peak
        </span>
      </div>

      {/* Controls */}
      <div style={{
        padding: '8px 14px',
        display: 'flex', gap: 8, alignItems: 'center',
        borderTop: '1px solid var(--border)',
        background: 'var(--bg-surface-hi)',
      }}>
        <button
          onClick={playing ? () => setPlaying(false) : handlePlay}
          style={{
            padding: '5px 14px',
            background: playing ? '#252847' : 'var(--cyan)',
            border: 'none', borderRadius: 4,
            color: playing ? 'var(--cyan)' : 'var(--bg-base)',
            fontFamily: 'JetBrains Mono, monospace', fontSize: 11, fontWeight: 700,
            cursor: 'pointer', letterSpacing: 1,
          }}
        >
          {playing ? '⏸ PAUSE' : '▶ PLAY'}
        </button>

        <button
          onClick={handleReset}
          style={{
            padding: '5px 14px',
            background: 'transparent',
            border: '1px solid var(--border-hi)', borderRadius: 4,
            color: 'var(--text-secondary)',
            fontFamily: 'JetBrains Mono, monospace', fontSize: 11,
            cursor: 'pointer', letterSpacing: 1,
          }}
        >
          ↩ RESET
        </button>

        {/* Time progress bar */}
        <div style={{ flex: 1, height: 3, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
          <div style={{
            height: '100%',
            width: `${ft > 0 ? Math.min(t / ft, 1) * 100 : 0}%`,
            background: 'var(--cyan)',
            borderRadius: 2,
          }} />
        </div>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'JetBrains Mono, monospace', minWidth: 38 }}>
          {t.toFixed(1)} s
        </span>

        {/* Scenario stub — disabled until AI route is ready */}
        {/* TODO: replace `disabled` with real input wired to applyScenario() */}
        <button
          disabled
          title="AI scenario mode — coming soon"
          style={{
            padding: '5px 10px',
            background: 'transparent',
            border: '1px dashed #252847', borderRadius: 4,
            color: '#3D4266',
            fontFamily: 'JetBrains Mono, monospace', fontSize: 10,
            cursor: 'not-allowed', letterSpacing: 1,
          }}
        >
          ✦ SCENARIO
        </button>
      </div>
    </div>
  )
}
