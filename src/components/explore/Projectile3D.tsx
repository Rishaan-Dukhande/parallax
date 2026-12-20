'use client'

import { memo, useRef, useState, useEffect, useMemo, useCallback, type CSSProperties } from 'react'
import { Canvas, useFrame, useThree, extend, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Line, Grid, Text } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import * as THREE from 'three'
import {
  validateParams, trajectory, flightTime, positionAt, velocityAt,
  type ProjectileParams,
} from '@/lib/sims/projectile'
import { useProjectileSim, fmt, type Readout, type SimStatus } from './ProjectileSimContext'
// R3F turns <threeLine> into new THREE.Line(). <line> can't be used because
// React already treats it as an SVG tag, so we register an alias instead.
extend({ ThreeLine: THREE.Line })
declare module '@react-three/fiber' {
  interface ThreeElements {
    threeLine: import('@react-three/fiber').ThreeElement<typeof THREE.Line>
  }
}

// ── Constants ────────────────────────────────────────────────────────────────

// Fixed framing: camera never auto-zooms to fit the trajectory.
const CAM_POS: [number, number, number] = [60, 50, 110]
const CAM_TARGET = new THREE.Vector3(60, 8, 0)
const SCENE_BG = new THREE.Color('#EAF3FF')

const VSCALE = 3        // world-units per m/s — barrel length encodes v0
const ARROW_SCALE = 0.35 // world-units per m/s for velocity arrows
const MAX_TRAIL = 600   // pre-allocated trail buffer size
const TICK_MS = 33      // how often the frame loop publishes a live snapshot to React

interface GhostShot { id: number; params: ProjectileParams }

// ── Ground, grid, distance labels ──────────────────────────────────────────

function Ground({ enableShadows }: { enableShadows: boolean }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[60, -0.002, 0]} receiveShadow={enableShadows}>
        <planeGeometry args={[220, 60]} />
        <meshStandardMaterial color="#EEF3EC" />
      </mesh>
      {/*
        Grid shader swaps y↔z internally (position.xzy) so the mesh lies flat
        in the XZ plane without an extra rotation.
      */}
      <Grid
        position={[60, 0, 0]}
        args={[220, 60]}
        cellSize={1}
        cellColor="#D5DDD3"
        cellThickness={0.6}
        sectionSize={10}
        sectionColor="#B8C4B5"
        sectionThickness={1.2}
        fadeDistance={160}
        fadeStrength={1}
      />
      {Array.from({ length: 13 }, (_, i) => i * 10).map(x => (
        <Text
          key={x}
          position={[x, 0.05, 4]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={1.2}
          color="#64748B"
          anchorX="center"
          anchorY="middle"
        >
          {`${x}m`}
        </Text>
      ))}
    </group>
  )
}

// ── Cannon ──────────────────────────────────────────────────────────────────
// Barrel length encodes v0 (VSCALE world-units per m/s).
// CylinderGeometry points along +Y; rotating by (θ−π/2) around Z aligns it
// with the launch direction (cosθ, sinθ, 0).

function Cannon({ params, enableShadows }: { params: ProjectileParams; enableShadows: boolean }) {
  const θ = params.angleDeg * (Math.PI / 180)
  const L = Math.max(1.5, params.v0 / VSCALE)
  const R = 0.2
  const barrelPos: [number, number, number] = [
    Math.cos(θ) * L / 2,
    params.h0 + Math.sin(θ) * L / 2,
    0,
  ]

  return (
    <group>
      {params.h0 > 0.1 && (
        <mesh position={[0, params.h0 / 2, 0]} castShadow={enableShadows}>
          <boxGeometry args={[1, params.h0, 1]} />
          <meshStandardMaterial color="#CBD5E1" />
        </mesh>
      )}
      <mesh position={[0, params.h0 + 0.2, 0]} castShadow={enableShadows}>
        <boxGeometry args={[1.2, 0.4, 1.2]} />
        <meshStandardMaterial color="#94A3B8" />
      </mesh>
      <mesh position={barrelPos} rotation={[0, 0, θ - Math.PI / 2]} castShadow={enableShadows}>
        <cylinderGeometry args={[R, R * 1.3, L, 8]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
    </group>
  )
}

// ── DragHandle ──────────────────────────────────────────────────────────────
// Glowing sphere at the barrel tip. Pointer-down starts a drag:
// window pointermove casts event.ray against the z=0 plane; the intersection
// distance encodes v0, the angle encodes angleDeg.

interface DragHandleProps {
  params: ProjectileParams
  paramsRef: React.MutableRefObject<ProjectileParams>
  setParams: (p: ProjectileParams) => void
  orbitRef: React.MutableRefObject<OrbitControlsImpl | null>
  onDragStart: () => void
}

function DragHandle({ params, paramsRef, setParams, orbitRef, onDragStart }: DragHandleProps) {
  const { camera, raycaster, gl } = useThree()
  const plane  = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), [])
  const hitPt  = useMemo(() => new THREE.Vector3(), [])
  const ndc    = useMemo(() => new THREE.Vector2(), [])

  const θ = params.angleDeg * (Math.PI / 180)
  const L = Math.max(1.5, params.v0 / VSCALE)
  const handlePos: [number, number, number] = [
    Math.cos(θ) * L,
    params.h0 + Math.sin(θ) * L,
    0,
  ]

  // Track active drag cleanup so unmounting mid-drag removes window listeners.
  const activeCleanupRef = useRef<(() => void) | null>(null)
  useEffect(() => () => { activeCleanupRef.current?.() }, [])

  const startDrag = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (orbitRef.current) orbitRef.current.enabled = false
    onDragStart()

    function onMove(ev: PointerEvent) {
      const rect = gl.domElement.getBoundingClientRect()
      ndc.set(
        ((ev.clientX - rect.left) / rect.width)  *  2 - 1,
        ((ev.clientY - rect.top)  / rect.height) * -2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      if (!raycaster.ray.intersectPlane(plane, hitPt)) return
      const h0  = paramsRef.current.h0
      const dx  = hitPt.x
      const dy  = hitPt.y - h0
      const dist = Math.hypot(dx, dy)
      if (dist < 0.5) return
      setParams(validateParams({
        ...paramsRef.current,
        angleDeg: Math.atan2(dy, dx) * (180 / Math.PI),
        v0: dist * VSCALE,
      }).params)
    }

    function onUp() {
      if (orbitRef.current) orbitRef.current.enabled = true
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup',   onUp)
      activeCleanupRef.current = null
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup',   onUp)
    activeCleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [camera, gl, raycaster, plane, hitPt, ndc, orbitRef, paramsRef, setParams, onDragStart])

  return (
    <mesh position={handlePos} onPointerDown={startDrag}>
      <sphereGeometry args={[0.45, 12, 8]} />
      <meshStandardMaterial color="#7C3AED" emissive="#7C3AED" emissiveIntensity={0.4} />
    </mesh>
  )
}

// ── Trajectory dashed arc ──────────────────────────────────────────────────

function TrajectoryArc({ params }: { params: ProjectileParams }) {
  const pts = trajectory(params, 200).map(
    ({ x, y }): [number, number, number] => [x, y, 0],
  )
  if (pts.length < 2) return null
  return (
    <Line
      points={pts}
      color="#7C3AED"
      lineWidth={1.5}
      dashed
      dashSize={1.5}
      gapSize={1.5}
      opacity={0.5}
      transparent
    />
  )
}

// ── Ghost arcs (past shots) ─────────────────────────────────────────────────

function GhostArcs({ ghosts }: { ghosts: GhostShot[] }) {
  return (
    <>
      {ghosts.map(g => {
        const pts = trajectory(g.params, 100).map(
          ({ x, y }): [number, number, number] => [x, y, 0],
        )
        if (pts.length < 2) return null
        // Label at the apex
        const v0y   = g.params.v0 * Math.sin(g.params.angleDeg * Math.PI / 180)
        const tPeak = v0y > 0 ? v0y / g.params.g : 0
        const apex  = positionAt(g.params, tPeak)
        return (
          <group key={g.id}>
            <Line
              points={pts}
              color="#14B8A6"
              lineWidth={1}
              opacity={0.4}
              transparent
              dashed
              dashSize={1}
              gapSize={1}
            />
            <Text
              position={[apex.x, apex.y + 2, 0]}
              fontSize={1}
              color="#475569"
              anchorX="center"
              anchorY="bottom"
            >
              {`v0=${g.params.v0.toFixed(0)} th=${g.params.angleDeg.toFixed(0)}`}
            </Text>
          </group>
        )
      })}
    </>
  )
}

// ── Velocity arrows ────────────────────────────────────────────────────────
// vx arrow = blue (horizontal), vy arrow = coral (vertical).
// ConeGeometry tip is at +Y/2; we offset the mesh so the tip lands exactly
// at the arrow endpoint.

function VelocityArrows({ readout }: { readout: Readout }) {
  const { x, y, vx, vy } = readout
  const H = 0.9  // arrowhead height
  const R = 0.3  // arrowhead radius
  const origin: [number, number, number] = [x, y, 0]

  const vxLen = vx * ARROW_SCALE
  const vyLen = vy * ARROW_SCALE
  const vxEnd: [number, number, number] = [x + vxLen, y, 0]
  const vyEnd: [number, number, number] = [x, y + vyLen, 0]

  // For a horizontal arrow (pointing ±X):
  //   rotate cone around Z by -(π/2) for +X, +(π/2) for −X
  //   then offset center backwards by H/2 so tip lands on vxEnd.
  const vxSign    = vx >= 0 ? 1 : -1
  const vxConePos: [number, number, number] = [vxEnd[0] - vxSign * H / 2, y, 0]
  const vxConeRot: [number, number, number] = [0, 0, vx >= 0 ? -Math.PI / 2 : Math.PI / 2]

  const vySign    = vy >= 0 ? 1 : -1
  const vyConePos: [number, number, number] = [x, vyEnd[1] - vySign * H / 2, 0]
  const vyConeRot: [number, number, number] = [0, 0, vy >= 0 ? 0 : Math.PI]

  return (
    <group>
      {Math.abs(vxLen) > 0.1 && (
        <>
          <Line points={[origin, vxEnd]} color="#3B82F6" lineWidth={2} />
          <mesh position={vxConePos} rotation={vxConeRot}>
            <coneGeometry args={[R, H, 7]} />
            <meshBasicMaterial color="#3B82F6" />
          </mesh>
          <Text
            position={[vxEnd[0] + vxSign * 0.8, y, 0]}
            fontSize={0.8}
            color="#475569"
            anchorX={vx >= 0 ? 'left' : 'right'}
            anchorY="middle"
          >
            vx
          </Text>
        </>
      )}
      {Math.abs(vyLen) > 0.1 && (
        <>
          <Line points={[origin, vyEnd]} color="#FF6B4A" lineWidth={2} />
          <mesh position={vyConePos} rotation={vyConeRot}>
            <coneGeometry args={[R, H, 7]} />
            <meshBasicMaterial color="#FF6B4A" />
          </mesh>
          <Text
            position={[x - 0.8, vyEnd[1] + vySign * 0.8, 0]}
            fontSize={0.8}
            color="#475569"
            anchorX="right"
            anchorY="middle"
          >
            vy
          </Text>
        </>
      )}
    </group>
  )
}

// Scene re-renders on every live snapshot (~30 Hz) now that the readout is shared
// with the info panel, so memoise the parts whose inputs rarely change.
const GroundM        = memo(Ground)
const CannonM        = memo(Cannon)
const TrajectoryArcM = memo(TrajectoryArc)
const GhostArcsM     = memo(GhostArcs)

// ── Scene ───────────────────────────────────────────────────────────────────

interface SceneProps {
  params: ProjectileParams
  setParams: (p: ProjectileParams) => void
  simStatus: SimStatus
  setSimStatus: (s: SimStatus) => void
  ghosts: GhostShot[]
  /** Where to draw the velocity arrows, or null for none. */
  arrowReadout: Readout | null
  setReadout: (r: Readout | null) => void
  /** Throttled live snapshot for the info panel. */
  onTick: (r: Readout) => void
  onLand: (p: ProjectileParams) => void
  launchRequestRef: React.MutableRefObject<number>
  /** Simulation clock (seconds). Owned by the parent so the play/pause button can read it. */
  tRef: React.MutableRefObject<number>
  enableShadows: boolean
}

function Scene({
  params, setParams,
  simStatus, setSimStatus,
  ghosts,
  arrowReadout, setReadout,
  onTick,
  onLand,
  launchRequestRef,
  tRef,
  enableShadows,
}: SceneProps) {
  const orbitRef = useRef<OrbitControlsImpl>(null)
  const { scene } = useThree()

  // Mirror props to refs so useFrame always reads latest without stale closures.
  const paramsRef    = useRef(params)
  const statusRef    = useRef(simStatus)
  useEffect(() => { paramsRef.current = params  }, [params])
  useEffect(() => { statusRef.current = simStatus }, [simStatus])

  // Sky-blue fog so the grid fades into the horizon.
  useEffect(() => {
    scene.fog = new THREE.Fog('#EAF3FF', 120, 400)
    return () => { scene.fog = null }
  }, [scene])

  // Animation state (all refs — no React setState inside useFrame, except the throttled onTick)
  const lastLaunchRef = useRef(-1)
  const landedRef     = useRef(false)
  const lastTickRef   = useRef(0)

  // Ball mesh — position mutated directly in useFrame
  const ballRef = useRef<THREE.Mesh>(null)

  // Trail: pre-allocated Float32Array, geometry ref updated in useFrame
  const trailBuf      = useMemo(() => new Float32Array(MAX_TRAIL * 3), [])
  const trailCountRef = useRef(0)
  const trailGeoRef   = useRef<THREE.BufferGeometry>(null)
  // Persistent THREE.Line object so we never re-create geometry
  const trailMat = useMemo(
    () => new THREE.LineBasicMaterial({
      color: new THREE.Color('#FF6B4A'),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
    [],
  )

  // Directional light ref — configure shadow camera once on mount.
  const dirLightRef = useRef<THREE.DirectionalLight>(null)
  useEffect(() => {
    if (!dirLightRef.current) return
    const s = dirLightRef.current.shadow
    s.mapSize.set(1024, 1024)
    const cam = s.camera as THREE.OrthographicCamera
    cam.left = -50; cam.right = 200; cam.top = 100; cam.bottom = -20; cam.far = 500
    cam.updateProjectionMatrix()
  }, [])

  useFrame((_, delta) => {
    // ── detect new launch request ───────────────────────────────────────────
    if (launchRequestRef.current !== lastLaunchRef.current) {
      lastLaunchRef.current = launchRequestRef.current
      tRef.current = 0
      trailCountRef.current = 0
      landedRef.current = false
      if (trailGeoRef.current) trailGeoRef.current.setDrawRange(0, 0)
      if (ballRef.current) {
        const { x, y } = positionAt(paramsRef.current, 0)
        ballRef.current.position.set(x, y, 0)
        ballRef.current.visible = true
      }
    }

    if (statusRef.current !== 'flying') return

    const p  = paramsRef.current
    const ft = flightTime(p)
    tRef.current = Math.min(tRef.current + Math.min(delta, 0.05), ft)
    const t   = tRef.current
    const pos = positionAt(p, t)

    // ── update ball position ────────────────────────────────────────────────
    if (ballRef.current) ballRef.current.position.set(pos.x, pos.y, 0)

    // ── update trail buffer ─────────────────────────────────────────────────
    const i = trailCountRef.current
    if (i < MAX_TRAIL) {
      trailBuf[i * 3]     = pos.x
      trailBuf[i * 3 + 1] = pos.y
      trailBuf[i * 3 + 2] = 0
      trailCountRef.current = i + 1
    }
    if (trailGeoRef.current) {
      const attr = trailGeoRef.current.attributes.position as THREE.BufferAttribute
      attr.needsUpdate = true
      trailGeoRef.current.setDrawRange(0, trailCountRef.current)
    }

    // ── publish a live snapshot (throttled; always on the landing frame) ────
    const now = performance.now()
    if (t >= ft || now - lastTickRef.current >= TICK_MS) {
      lastTickRef.current = now
      const vel = velocityAt(p, t)
      onTick({ t, x: pos.x, y: pos.y, vx: vel.vx, vy: vel.vy })
    }

    // ── landing ─────────────────────────────────────────────────────────────
    if (t >= ft && !landedRef.current) {
      landedRef.current = true
      onLand(p)
      setSimStatus('landed')
    }
  })

  // Ball click: toggle pause / resume
  function handleBallClick(e: ThreeEvent<PointerEvent>) {
    e.stopPropagation()
    if (statusRef.current === 'flying') {
      const p   = paramsRef.current
      const t   = tRef.current
      const pos = positionAt(p, t)
      const vel = velocityAt(p, t)
      setReadout({ t, x: pos.x, y: pos.y, vx: vel.vx, vy: vel.vy })
      setSimStatus('paused')
    } else if (statusRef.current === 'paused') {
      setReadout(null)
      setSimStatus('flying')
    }
  }

  const handleDragStart = useCallback(() => {
    setSimStatus('idle')
    setReadout(null)
  }, [setSimStatus, setReadout])

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight
        ref={dirLightRef}
        position={[80, 60, 40]}
        intensity={1.2}
        castShadow={enableShadows}
      />
      <OrbitControls
        ref={orbitRef}
        target={CAM_TARGET}
        makeDefault
        maxPolarAngle={Math.PI / 2 - 0.05}
        minDistance={30}
        maxDistance={280}
        enablePan={false}
      />

      <GroundM enableShadows={enableShadows} />
      <CannonM params={params} enableShadows={enableShadows} />
      <DragHandle
        params={params}
        paramsRef={paramsRef}
        setParams={setParams}
        orbitRef={orbitRef}
        onDragStart={handleDragStart}
      />
      <TrajectoryArcM params={params} />
      <GhostArcsM ghosts={ghosts} />

      {/* Ball — position driven by useFrame, never by React state */}
      <mesh ref={ballRef} visible={false} onPointerDown={handleBallClick} castShadow={enableShadows}>
        <sphereGeometry args={[0.55, 16, 12]} />
        <meshStandardMaterial
          color="#FF6B4A"
          emissive="#FF6B4A"
          emissiveIntensity={0.7}
        />
      </mesh>

      {/* Glowing trail — geometry mutated directly in useFrame */}
      <threeLine>
        <bufferGeometry ref={trailGeoRef}>
          <bufferAttribute
            attach="attributes-position"
            args={[trailBuf, 3]}
          />
        </bufferGeometry>
        <primitive object={trailMat} attach="material" />
      </threeLine>

      {/* Velocity arrows — Vectors toggle, or automatically while paused */}
      {arrowReadout && <VelocityArrows readout={arrowReadout} />}
    </>
  )
}

// ── Floating controls ───────────────────────────────────────────────────────

const SURFACE_SHADOW = '0 2px 8px rgba(0,0,0,0.06)'

function PlayPauseButton({ status, onClick }: { status: SimStatus; onClick: () => void }) {
  const flying = status === 'flying'
  const label = flying ? 'Pause' : status === 'paused' ? 'Resume' : status === 'landed' ? 'Launch again' : 'Launch'
  return (
    <button
      className="ex-btn ex-dark ex-lift"
      onClick={onClick}
      aria-label={label}
      title={`${label} (Space)`}
      style={{
        width: 48, height: 48, borderRadius: 24, border: 'none', background: '#111827', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flexShrink: 0,
      }}
    >
      {flying ? (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><rect x="3" y="2" width="4" height="14" rx="1.5" fill="currentColor" /><rect x="11" y="2" width="4" height="14" rx="1.5" fill="currentColor" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d="M5 2.5v13a1 1 0 0 0 1.5.86l10-6.5a1 1 0 0 0 0-1.72l-10-6.5A1 1 0 0 0 5 2.5Z" fill="currentColor" /></svg>
      )}
    </button>
  )
}

type View = '3d' | 'side'

function Segmented({
  view, onView, showVectors, onToggleVectors,
}: { view: View; onView: (v: View) => void; showVectors: boolean; onToggleVectors: () => void }) {
  const seg = (active: boolean): CSSProperties => ({
    height: 40, padding: '0 16px', borderRadius: 20, border: 'none',
    background: active ? '#fff' : 'transparent',
    boxShadow: active ? SURFACE_SHADOW : 'none',
    color: active ? '#111827' : '#6B7280',
    fontSize: 14, fontWeight: 500, whiteSpace: 'nowrap',
  })
  return (
    <div role="group" aria-label="View options" style={{ display: 'flex', gap: 2, padding: 4, borderRadius: 28, background: '#F3F4F6' }}>
      <button className="ex-btn ex-seg" data-active={view === '3d'} aria-pressed={view === '3d'} onClick={() => onView('3d')} style={seg(view === '3d')}>
        3D view
      </button>
      <button className="ex-btn ex-seg" data-active={view === 'side'} aria-pressed={view === 'side'} onClick={() => onView('side')} style={seg(view === 'side')}>
        Side view
      </button>
      <button className="ex-btn ex-seg" data-active={showVectors} aria-pressed={showVectors} onClick={onToggleVectors} style={seg(showVectors)}>
        Vectors
      </button>
    </div>
  )
}

// ── Value pill: click to edit, Enter commits ────────────────────────────────

function ValuePill({
  label, value, unit, onCommit,
}: {
  label: string; value: number; unit: string; onCommit: (v: number) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft,   setDraft  ] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelledRef = useRef(false)

  useEffect(() => { if (editing) { cancelledRef.current = false; inputRef.current?.focus() } }, [editing])

  const commit = () => {
    if (cancelledRef.current) { setEditing(false); return }
    const v = parseFloat(draft)
    if (!isNaN(v)) onCommit(v)
    setEditing(false)
  }

  const base: CSSProperties = {
    height: 40, borderRadius: 20, background: '#fff', border: '1px solid #E5E7EB',
    display: 'flex', alignItems: 'center', gap: 6, padding: '0 16px', fontSize: 15,
  }

  if (editing) {
    return (
      <label style={{ ...base, borderColor: '#2563EB', padding: '0 14px' }}>
        <span style={{ color: '#6B7280' }}>{label}</span>
        <input
          ref={inputRef}
          className="ex-mono"
          inputMode="decimal"
          aria-label={`${label} (${unit})`}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onFocus={e => e.currentTarget.select()}
          onKeyDown={e => {
            if (e.key === 'Enter')  { e.preventDefault(); commit() }
            if (e.key === 'Escape') { cancelledRef.current = true; setEditing(false) }
          }}
          onBlur={commit}
          style={{
            width: 64, border: 'none', outline: 'none', background: 'transparent',
            fontSize: 16, fontWeight: 600, color: '#111827', padding: 0,
          }}
        />
        <span style={{ color: '#6B7280', fontSize: 13 }}>{unit}</span>
      </label>
    )
  }

  return (
    <button
      className="ex-btn ex-pill"
      aria-label={`${label}: ${fmt(value)} ${unit}. Click to edit.`}
      onClick={() => { setDraft(fmt(value)); setEditing(true) }}
      style={base}
    >
      <span style={{ color: '#6B7280' }}>{label}</span>
      <span className="ex-mono" style={{ fontSize: 16, fontWeight: 600, color: '#111827' }}>{fmt(value)}</span>
      <span style={{ color: '#6B7280', fontSize: 13 }}>{unit}</span>
    </button>
  )
}

// ── Paused readout ──────────────────────────────────────────────────────────

function PausedHint({ readout }: { readout: Readout }) {
  const rows: [string, string][] = [
    ['t',  `${fmt(readout.t, 2)} s`],
    ['x',  `${fmt(readout.x)} m`],
    ['y',  `${fmt(readout.y)} m`],
    ['vx', `${fmt(readout.vx)} m/s`],
    ['vy', `${fmt(readout.vy)} m/s`],
  ]
  return (
    <div style={{
      position: 'absolute', top: 16, left: 16,
      background: '#fff', border: '1px solid #E5E7EB', borderRadius: 16, boxShadow: SURFACE_SHADOW,
      padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 4, pointerEvents: 'none',
    }}>
      {rows.map(([label, val]) => (
        <div key={label} className="ex-mono" style={{ display: 'flex', gap: 10, fontSize: 13 }}>
          <span style={{ color: '#6B7280', minWidth: 20 }}>{label}</span>
          <span style={{ color: '#111827' }}>{val}</span>
        </div>
      ))}
      <div style={{ marginTop: 4, fontSize: 12, color: '#6B7280' }}>Paused. Press play or click the ball.</div>
    </div>
  )
}

// ── Main export ──────────────────────────────────────────────────────────────

export default function Projectile3D() {
  // Params, status and the live snapshot live in the shared provider so the
  // info panel can read the same values (see ProjectileSimContext).
  const { params, setParams, simStatus, setSimStatus, live, setLive } = useProjectileSim()
  const [ghosts,    setGhosts   ] = useState<GhostShot[]>([])
  const [readout,   setReadout  ] = useState<Readout | null>(null)
  const [enableShadows, setEnableShadows] = useState(false)

  // TODO(next piece): wire `view` to real camera presets — '3d' = the current
  // orbit camera, 'side' = an orthographic camera looking down the z axis.
  // For now the segmented control only records the choice.
  const [view, setView] = useState<View>('3d')
  const [showVectors, setShowVectors] = useState(false)

  // Shared ref: incrementing triggers a fresh launch inside the Canvas loop.
  const launchRequestRef = useRef(0)
  const tRef = useRef(0)

  // Enable soft shadows only on screens wide enough to absorb the GPU cost.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    setEnableShadows(mq.matches)
    const handler = (e: MediaQueryListEvent) => setEnableShadows(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // Back to idle (drag started, params edited after landing): drop stale snapshots.
  useEffect(() => {
    if (simStatus === 'idle') { setLive(null); setReadout(null) }
  }, [simStatus, setLive])

  const handleLaunch = useCallback(() => {
    if (simStatus === 'paused') {
      // Resume from where the user paused
      setReadout(null)
      setSimStatus('flying')
    } else {
      // New / re-launch
      launchRequestRef.current += 1
      setSimStatus('flying')
      setReadout(null)
    }
  }, [simStatus, setSimStatus])

  // Play/pause: pauses while flying, otherwise launches or resumes.
  const handlePlayPause = useCallback(() => {
    if (simStatus === 'flying') {
      const t   = tRef.current
      const pos = positionAt(params, t)
      const vel = velocityAt(params, t)
      setReadout({ t, x: pos.x, y: pos.y, vx: vel.vx, vy: vel.vy })
      setSimStatus('paused')
    } else {
      handleLaunch()
    }
  }, [simStatus, params, setSimStatus, handleLaunch])

  const handleLand = useCallback((landParams: ProjectileParams) => {
    setGhosts(prev => [...prev, { id: Date.now(), params: landParams }].slice(-3))
  }, [])

  // Space key → play / pause (buttons handle Space natively, so skip them)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== 'Space') return
      if (e.target instanceof HTMLInputElement) return
      if (e.target instanceof HTMLTextAreaElement) return
      if (e.target instanceof HTMLButtonElement) return
      e.preventDefault()
      handlePlayPause()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handlePlayPause])

  // Pill commits go through validateParams. Editing mid-flight restarts the shot
  // with the new values; otherwise it just resets to idle.
  function updateParam(patch: Partial<ProjectileParams>) {
    setParams(prev => validateParams({ ...prev, ...patch }).params)
    if (simStatus === 'flying' || simStatus === 'paused') {
      launchRequestRef.current += 1
      setReadout(null)
      setSimStatus('flying')
    } else {
      setSimStatus('idle')
    }
  }

  const arrowReadout = useMemo<Readout | null>(() => {
    if (!showVectors && simStatus !== 'paused') return null
    if (readout) return readout
    if (live) return live
    return { t: 0, ...positionAt(params, 0), ...velocityAt(params, 0) }
  }, [showVectors, simStatus, readout, live, params])

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {/* Three.js canvas */}
      <Canvas
        camera={{ position: CAM_POS, fov: 50, near: 0.1, far: 600 }}
        scene={{ background: SCENE_BG }}
        shadows={enableShadows}
        dpr={[1, 2]}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <Scene
          params={params}
          setParams={setParams}
          simStatus={simStatus}
          setSimStatus={setSimStatus}
          ghosts={ghosts}
          arrowReadout={arrowReadout}
          setReadout={setReadout}
          onTick={setLive}
          onLand={handleLand}
          launchRequestRef={launchRequestRef}
          tRef={tRef}
          enableShadows={enableShadows}
        />
      </Canvas>

      {simStatus === 'paused' && readout && <PausedHint readout={readout} />}

      {/* Floating pill toolbar. The wrapper ignores pointers so the scene stays draggable around it. */}
      <div style={{
        position: 'absolute', left: 12, right: 12, bottom: 16,
        display: 'flex', justifyContent: 'center', pointerEvents: 'none',
      }}>
        <div style={{
          pointerEvents: 'auto',
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10,
          padding: 8, borderRadius: 32,
          background: 'rgba(255,255,255,0.96)', border: '1px solid #E5E7EB', boxShadow: SURFACE_SHADOW,
        }}>
          <PlayPauseButton status={simStatus} onClick={handlePlayPause} />
          <Segmented
            view={view}
            onView={setView}
            showVectors={showVectors}
            onToggleVectors={() => setShowVectors(v => !v)}
          />
          <ValuePill label="v₀" value={params.v0}       unit="m/s" onCommit={v => updateParam({ v0: v })} />
          <ValuePill label="θ"  value={params.angleDeg} unit="°"   onCommit={v => updateParam({ angleDeg: v })} />
          <ValuePill label="h₀" value={params.h0}       unit="m"   onCommit={v => updateParam({ h0: v })} />
          <button
            className="ex-btn ex-text-btn"
            disabled={ghosts.length === 0}
            onClick={() => setGhosts([])}
            style={{
              height: 40, padding: '0 12px', background: 'transparent', border: 'none', borderRadius: 12,
              color: '#6B7280', fontSize: 13, opacity: ghosts.length === 0 ? 0.45 : 1,
            }}
          >
            Clear ghosts
          </button>
        </div>
      </div>

    </div>
  )
}
