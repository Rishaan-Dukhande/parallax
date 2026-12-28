'use client'

import { memo, useRef, useState, useEffect, useMemo, useCallback, type CSSProperties } from 'react'
import { Canvas, useFrame, useThree, extend, type ThreeEvent } from '@react-three/fiber'
import {
  OrbitControls, Line, Text, RoundedBox, Environment, Lightformer, ContactShadows, Billboard,
} from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import * as THREE from 'three'
import {
  validateParams, trajectory, flightTime, positionAt, velocityAt, range,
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
// 1 world unit = 1 meter. x = distance from the cliff edge, y = height above the
// water, z = depth (the flight happens in the z = 0 plane).

type View = '3d' | 'side'

const VSCALE = 3         // meters of aim rod per m/s — rod length encodes v0
const ARROW_SCALE = 0.35 // meters per m/s for velocity arrows
const MAX_TRAIL = 600    // pre-allocated trail buffer size
const TICK_MS = 33       // how often the frame loop publishes a live snapshot to React

const BALL_R = 0.3
const HIT_RADIUS = 2     // m — landing this close to the boat's center is a hit
const BOAT_MIN = 20
const BOAT_MAX = 45
const TEE_DROP = 0.3     // cliff top sits this far below the ball center so the ball rests on it

const SKY_TOP = '#DCEBFA'
const HORIZON = '#F7F3EC'

// Framing is computed ONCE from the cliff height at mount and the boat's possible
// range (20–45 m). It never reacts to a shot.
const FRAME_X0 = -17
const FRAME_X1 = BOAT_MAX + 11
const FRAME_CX = (FRAME_X0 + FRAME_X1) / 2
const FRAME_W  = FRAME_X1 - FRAME_X0
const CAM_FOV  = 40
const SIDE_FOV = 14      // low field of view → textbook-diagram look
const ANIM_MS  = 600

function frameTarget(h0: number) {
  return new THREE.Vector3(FRAME_CX, Math.max(h0 * 0.75, 6), 0)
}

function framePose(view: View, aspect: number, h0: number) {
  const target = frameTarget(h0)
  const fov = view === 'side' ? SIDE_FOV : CAM_FOV
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov) / 2)
  const frameH = Math.max(36, h0 * 1.8)
  const dist = Math.max(FRAME_W / 2 / (tanHalf * aspect), frameH / 2 / tanHalf)
  if (view === 'side') {
    return { fov, pos: new THREE.Vector3(target.x, target.y, target.z + dist) }
  }
  const az = 0.38, el = 0.22 // seen from the side, a little from the front and above
  const d = dist * 1.08
  return {
    fov,
    pos: new THREE.Vector3(
      target.x + d * Math.sin(az) * Math.cos(el),
      target.y + d * Math.sin(el),
      target.z + d * Math.cos(az) * Math.cos(el),
    ),
  }
}

function randomBoatX(prev?: number) {
  let x: number
  do { x = Math.round((BOAT_MIN + Math.random() * (BOAT_MAX - BOAT_MIN)) * 2) / 2 }
  while (prev !== undefined && Math.abs(x - prev) < 5)
  return x
}

interface GhostShot { id: number; params: ProjectileParams }
interface ShotResult { id: number; landX: number; dx: number; hit: boolean; v0: number; angleDeg: number }
interface BurstInfo { id: number; x: number; hit: boolean }

const NO_RAYCAST = () => {}

// ── Sky, water, cliff, kicker, boat ──────────────────────────────────────────

// Gradient dome that follows the camera. Includes the tone-mapping/colorspace
// chunks so it matches the fogged water at the horizon.
function SkyDome() {
  const ref = useRef<THREE.Mesh>(null)
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(SKY_TOP) },
      horizon: { value: new THREE.Color(HORIZON) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top;
      uniform vec3 horizon;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        gl_FragColor = vec4(mix(horizon, top, smoothstep(0.0, 0.55, h)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), [])
  useFrame(({ camera }) => { ref.current?.position.copy(camera.position) })
  return (
    <mesh ref={ref} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1500, 32, 16]} />
    </mesh>
  )
}

function Water({ enableShadows }: { enableShadows: boolean }) {
  // Radial alpha map: opaque near the scene, slightly see-through toward the far edge.
  const alphaMap = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.5, '#ffffff')
    g.addColorStop(1, '#8c8c8c')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  }, [])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[FRAME_CX, 0, 0]} receiveShadow={enableShadows}>
        <planeGeometry args={[2400, 2400]} />
        <meshStandardMaterial color="#4FA3D9" roughness={0.2} metalness={0.1} transparent alphaMap={alphaMap} />
      </mesh>
      {/* Distance scale lying on the water */}
      {[0, 10, 20, 30, 40, 50].map(x => (
        <Text
          key={x}
          position={[x, 0.08, 6]}
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={1.4}
          color="#EAF3FF"
          fillOpacity={0.85}
          anchorX="center"
          anchorY="middle"
        >
          {`${x} m`}
        </Text>
      ))}
    </group>
  )
}

const CLIFF_W = 18
const CLIFF_D = 24

// Rocky cliff whose visible height follows h0. The stone body runs well below the
// waterline so no gap shows; the grass slab's top is TEE_DROP under the ball.
function Cliff({ h0, enableShadows }: { h0: number; enableShadows: boolean }) {
  const top = h0 - TEE_DROP - 0.2        // top of the stone
  const bottom = -3
  const bodyH = top - bottom
  return (
    <group>
      <RoundedBox
        args={[CLIFF_W, bodyH, CLIFF_D]} radius={0.6} smoothness={4}
        position={[-CLIFF_W / 2, (top + bottom) / 2, 0]}
        castShadow={enableShadows} receiveShadow={enableShadows}
      >
        <meshStandardMaterial color="#A8977F" roughness={0.9} metalness={0} />
      </RoundedBox>
      <RoundedBox
        args={[CLIFF_W + 0.15, 0.3, CLIFF_D + 0.15]} radius={0.1} smoothness={3}
        position={[-CLIFF_W / 2 + 0.05, top + 0.05, 0]}
        castShadow={enableShadows} receiveShadow={enableShadows}
      >
        <meshStandardMaterial color="#7FB069" roughness={1} />
      </RoundedBox>
    </group>
  )
}

// The kicker stands at the cliff edge behind the tee. The thin rod from the ball
// to the drag handle encodes the launch direction and speed (VSCALE m per m/s).
function Kicker({ params, enableShadows }: { params: ProjectileParams; enableShadows: boolean }) {
  const θ = params.angleDeg * (Math.PI / 180)
  const L = Math.max(1.5, params.v0 / VSCALE)
  const feet = params.h0 - TEE_DROP
  const rodPos: [number, number, number] = [
    Math.cos(θ) * L / 2,
    params.h0 + Math.sin(θ) * L / 2,
    0,
  ]
  return (
    <group>
      {/* tee */}
      <mesh position={[0, params.h0 - 0.2, 0]}>
        <cylinderGeometry args={[0.05, 0.12, 0.2, 10]} />
        <meshStandardMaterial color="#D9C7A3" roughness={0.8} />
      </mesh>
      {/* kicker marker */}
      <group position={[-1.5, feet, 0]}>
        <mesh position={[0, 0.95, 0]} castShadow={enableShadows}>
          <capsuleGeometry args={[0.3, 0.9, 6, 12]} />
          <meshStandardMaterial color="#3B5BA9" roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.95, 0]} castShadow={enableShadows}>
          <sphereGeometry args={[0.26, 16, 12]} />
          <meshStandardMaterial color="#E8B88A" roughness={0.7} />
        </mesh>
      </group>
      {/* aim rod */}
      <mesh position={rodPos} rotation={[0, 0, θ - Math.PI / 2]}>
        <cylinderGeometry args={[0.05, 0.05, L, 8]} />
        <meshStandardMaterial color="#334155" roughness={0.6} />
      </mesh>
    </group>
  )
}

// Target boat: red hull, white deck and cabin, and a pole that shows its distance.
function Boat({ x, enableShadows }: { x: number; enableShadows: boolean }) {
  return (
    <group position={[x, 0, 0]}>
      <RoundedBox args={[6, 1.5, 2.6]} radius={0.35} smoothness={4} position={[0, 0.25, 0]} castShadow={enableShadows} receiveShadow={enableShadows}>
        <meshStandardMaterial color="#D64545" roughness={0.5} />
      </RoundedBox>
      <RoundedBox args={[5.5, 0.16, 2.2]} radius={0.05} smoothness={2} position={[0, 1.02, 0]} castShadow={enableShadows}>
        <meshStandardMaterial color="#F5F5F4" roughness={0.6} />
      </RoundedBox>
      <RoundedBox args={[2.2, 1.3, 1.8]} radius={0.2} smoothness={3} position={[-0.9, 1.75, 0]} castShadow={enableShadows}>
        <meshStandardMaterial color="#FAFAF9" roughness={0.5} />
      </RoundedBox>
      <RoundedBox args={[2.5, 0.2, 2.1]} radius={0.08} smoothness={2} position={[-0.9, 2.5, 0]} castShadow={enableShadows}>
        <meshStandardMaterial color="#D64545" roughness={0.5} />
      </RoundedBox>
      {/* distance marker */}
      <mesh position={[0, 5.6, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 6, 6]} />
        <meshStandardMaterial color="#374151" />
      </mesh>
      <Billboard position={[0, 9.2, 0]}>
        <Text fontSize={1.5} color="#111827" outlineWidth={0.06} outlineColor="#FFFFFF" anchorX="center" anchorY="middle">
          {`${x.toFixed(0)} m`}
        </Text>
      </Billboard>
    </group>
  )
}

// ── DragHandle ──────────────────────────────────────────────────────────────
// Sphere at the aim-rod tip. Pointer-down starts a drag:
// window pointermove casts event.ray against the z=0 plane; the intersection
// distance encodes v0, the angle encodes angleDeg.

interface DragHandleProps {
  params: ProjectileParams
  paramsRef: React.MutableRefObject<ProjectileParams>
  setParams: (p: ProjectileParams) => void
  orbitRef: React.MutableRefObject<OrbitControlsImpl | null>
  /** Whether orbiting is allowed once the drag ends (false in side view). */
  canOrbitRef: React.MutableRefObject<boolean>
  onDragStart: () => void
}

function DragHandle({ params, paramsRef, setParams, orbitRef, canOrbitRef, onDragStart }: DragHandleProps) {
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
      if (orbitRef.current) orbitRef.current.enabled = canOrbitRef.current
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
  }, [camera, gl, raycaster, plane, hitPt, ndc, orbitRef, canOrbitRef, paramsRef, setParams, onDragStart])

  return (
    <group position={handlePos} onPointerDown={startDrag}>
      <mesh>
        <sphereGeometry args={[0.35, 16, 12]} />
        <meshStandardMaterial color="#7C3AED" emissive="#7C3AED" emissiveIntensity={0.4} />
      </mesh>
      {/* Generous invisible hit area: the handle is small at this zoom level. */}
      <mesh>
        <sphereGeometry args={[1.3, 12, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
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
            fontSize={0.9}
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
            fontSize={0.9}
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

// ── Splash / confetti burst ─────────────────────────────────────────────────
// A pool of points flung up from the landing spot. Hits get colored confetti,
// misses a white splash. All motion is integrated in useFrame (no React state).

const BURST_N = 56
const BURST_LIFE = 1.6

function Burst({ burst }: { burst: BurstInfo | null }) {
  const pointsRef = useRef<THREE.Points>(null)
  const matRef = useRef<THREE.PointsMaterial>(null)
  const geoRef = useRef<THREE.BufferGeometry>(null)
  const pos = useMemo(() => new Float32Array(BURST_N * 3), [])
  const col = useMemo(() => new Float32Array(BURST_N * 3), [])
  const vel = useMemo(() => new Float32Array(BURST_N * 3), [])
  const age = useRef(BURST_LIFE)

  useEffect(() => {
    if (!burst || !geoRef.current || !pointsRef.current) return
    const palette = burst.hit
      ? ['#FF6B4A', '#F5A524', '#7C3AED', '#14B8A6', '#3B82F6']
      : ['#FFFFFF', '#D6EBFA']
    const c = new THREE.Color()
    for (let i = 0; i < BURST_N; i++) {
      const a = Math.random() * Math.PI * 2
      const speed = (burst.hit ? 7 : 4.5) * (0.4 + Math.random() * 0.8)
      pos[i * 3] = burst.x; pos[i * 3 + 1] = 0.3; pos[i * 3 + 2] = 0
      vel[i * 3]     = Math.cos(a) * speed * 0.7
      vel[i * 3 + 1] = (burst.hit ? 11 : 8) * (0.5 + Math.random() * 0.7)
      vel[i * 3 + 2] = Math.sin(a) * speed
      c.set(palette[i % palette.length])
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    geoRef.current.attributes.position.needsUpdate = true
    geoRef.current.attributes.color.needsUpdate = true
    age.current = 0
    pointsRef.current.visible = true
  }, [burst, pos, col, vel])

  useFrame((_, delta) => {
    const pts = pointsRef.current
    if (!pts || !pts.visible) return
    const dt = Math.min(delta, 0.05)
    age.current += dt
    if (age.current >= BURST_LIFE) { pts.visible = false; return }
    for (let i = 0; i < BURST_N; i++) {
      vel[i * 3 + 1] -= 9.8 * dt
      pos[i * 3]     += vel[i * 3] * dt
      pos[i * 3 + 1] = Math.max(0.1, pos[i * 3 + 1] + vel[i * 3 + 1] * dt)
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt
    }
    if (geoRef.current) geoRef.current.attributes.position.needsUpdate = true
    if (matRef.current) matRef.current.opacity = 1 - age.current / BURST_LIFE
  })

  return (
    <points ref={pointsRef} visible={false} frustumCulled={false}>
      <bufferGeometry ref={geoRef}>
        <bufferAttribute attach="attributes-position" args={[pos, 3]} />
        <bufferAttribute attach="attributes-color" args={[col, 3]} />
      </bufferGeometry>
      <pointsMaterial ref={matRef} size={0.45} vertexColors transparent depthWrite={false} />
    </points>
  )
}

// Scene re-renders on every live snapshot (~30 Hz) now that the readout is shared
// with the info panel, so memoise the parts whose inputs rarely change.
const SkyDomeM      = memo(SkyDome)
const WaterM        = memo(Water)
const CliffM        = memo(Cliff)
const KickerM       = memo(Kicker)
const BoatM         = memo(Boat)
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
  view: View
  boatX: number
  result: ShotResult | null
  burst: BurstInfo | null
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
  view, boatX, result, burst,
}: SceneProps) {
  const orbitRef = useRef<OrbitControlsImpl>(null)
  const { scene, camera, size, get } = useThree()

  // Mirror props to refs so useFrame always reads latest without stale closures.
  const paramsRef    = useRef(params)
  const statusRef    = useRef(simStatus)
  const viewRef      = useRef(view)
  useEffect(() => { paramsRef.current = params  }, [params])
  useEffect(() => { statusRef.current = simStatus }, [simStatus])
  useEffect(() => { viewRef.current = view }, [view])

  // Fog in the horizon color so the far water melts into the sky.
  useEffect(() => {
    scene.fog = new THREE.Fog(HORIZON, 400, 1100)
    return () => { scene.fog = null }
  }, [scene])

  // ── Camera: framed once from the initial cliff height, then only view changes ──
  const [frameH0] = useState(params.h0)
  const target = useMemo(() => frameTarget(frameH0), [frameH0])
  const canOrbitRef = useRef(true)
  const anim = useRef<{
    start: number; from: THREE.Vector3; fromFov: number; to: THREE.Vector3; toFov: number
  } | null>(null)
  const firstFrame = useRef(true)
  const aspectKey = Math.round((size.width / Math.max(size.height, 1)) * 10)

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const { size: s } = get()
    const pose = framePose(view, s.width / Math.max(s.height, 1), frameH0)
    canOrbitRef.current = view === '3d'
    if (firstFrame.current) {
      // First mount: snap into place, no animation.
      firstFrame.current = false
      cam.position.copy(pose.pos)
      cam.fov = pose.fov
      cam.updateProjectionMatrix()
      cam.lookAt(target)
      return
    }
    anim.current = {
      start: performance.now(),
      from: cam.position.clone(), fromFov: cam.fov,
      to: pose.pos, toFov: pose.fov,
    }
    if (orbitRef.current) orbitRef.current.enabled = false
  }, [view, aspectKey, camera, get, frameH0, target])

  // Animation state (all refs — no React setState inside useFrame, except the throttled onTick)
  const lastLaunchRef = useRef(-1)
  const landedRef     = useRef(false)
  const lastTickRef   = useRef(0)

  // Ball group — position mutated directly in useFrame
  const ballRef = useRef<THREE.Group>(null)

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

  // Sun shadow camera — configure once on mount.
  const dirLightRef = useRef<THREE.DirectionalLight>(null)
  useEffect(() => {
    if (!dirLightRef.current) return
    const s = dirLightRef.current.shadow
    s.mapSize.set(2048, 2048)
    s.radius = 4
    const cam = s.camera as THREE.OrthographicCamera
    cam.left = -80; cam.right = 80; cam.top = 80; cam.bottom = -80; cam.near = 1; cam.far = 400
    cam.updateProjectionMatrix()
  }, [])

  useFrame((_, delta) => {
    // ── camera transition between 3D and side view (~600 ms) ────────────────
    const a = anim.current
    if (a) {
      const cam = camera as THREE.PerspectiveCamera
      const k = Math.min(1, (performance.now() - a.start) / ANIM_MS)
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      cam.position.lerpVectors(a.from, a.to, e)
      cam.fov = a.fromFov + (a.toFov - a.fromFov) * e
      cam.updateProjectionMatrix()
      cam.lookAt(target)
      if (k >= 1) {
        anim.current = null
        if (orbitRef.current) orbitRef.current.enabled = canOrbitRef.current
      }
    }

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

    // ── idle: the ball waits on the tee (follows h0 edits and drags) ────────
    if (statusRef.current === 'idle') {
      trailCountRef.current = 0
      if (trailGeoRef.current) trailGeoRef.current.setDrawRange(0, 0)
      if (ballRef.current) {
        const { x, y } = positionAt(paramsRef.current, 0)
        ballRef.current.position.set(x, y, 0)
        ballRef.current.visible = true
      }
      return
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

  const ballActive = simStatus === 'flying' || simStatus === 'paused'

  return (
    <>
      <SkyDomeM />

      {/* Lighting: hemisphere fill + sun with soft shadows + a light-only environment */}
      <hemisphereLight args={[SKY_TOP, '#8E9AA6', 0.9]} />
      <directionalLight
        ref={dirLightRef}
        position={[60, 90, 70]}
        intensity={2.2}
        castShadow={enableShadows}
        shadow-bias={-0.0004}
      />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2} color="#FFFFFF" position={[0, 6, -10]} scale={[16, 8, 1]} />
        <Lightformer form="rect" intensity={1.2} color={SKY_TOP} position={[-8, 3, 4]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
        <Lightformer form="ring" intensity={1.5} color="#FFF4E0" position={[8, 8, 6]} scale={4} />
      </Environment>

      <OrbitControls
        ref={orbitRef}
        target={target}
        makeDefault
        enabled={view === '3d'}
        maxPolarAngle={Math.PI / 2 - 0.05}
        minDistance={20}
        maxDistance={400}
        enablePan={false}
      />

      <WaterM enableShadows={enableShadows} />
      <CliffM h0={params.h0} enableShadows={enableShadows} />
      <KickerM params={params} enableShadows={enableShadows} />
      <BoatM x={boatX} enableShadows={enableShadows} />

      {/* Soft grounding shadows under the cliff edge and the boat. Baked once and
          rebuilt (via key) only when the cliff height or boat position changes. */}
      <ContactShadows
        key={`cliff-${Math.round(params.h0)}`}
        position={[-6, 0.04, 0]} scale={44} far={Math.max(params.h0, 1) + 4}
        blur={2.5} opacity={0.4} frames={1} resolution={512} color="#1B3A52"
      />
      <ContactShadows
        key={`boat-${boatX}`}
        position={[boatX, 0.04, 0]} scale={12} far={4}
        blur={2} opacity={0.45} frames={1} resolution={256} color="#1B3A52"
      />

      <DragHandle
        params={params}
        paramsRef={paramsRef}
        setParams={setParams}
        orbitRef={orbitRef}
        canOrbitRef={canOrbitRef}
        onDragStart={handleDragStart}
      />
      <TrajectoryArcM params={params} />
      <GhostArcsM ghosts={ghosts} />

      {/* Ball — position driven by useFrame, never by React state. White with a
          dark inverted-hull outline so it reads against sky and water. */}
      <group ref={ballRef} visible={false} onPointerDown={handleBallClick}>
        <mesh castShadow={enableShadows}>
          <sphereGeometry args={[BALL_R, 24, 16]} />
          <meshStandardMaterial color="#FFFFFF" roughness={0.45} emissive="#FFFFFF" emissiveIntensity={0.15} />
        </mesh>
        <mesh>
          <sphereGeometry args={[BALL_R * 1.14, 24, 16]} />
          <meshBasicMaterial color="#475569" side={THREE.BackSide} />
        </mesh>
        {/* Larger invisible click target (only while the ball is moving or paused) */}
        <mesh raycast={ballActive ? undefined : NO_RAYCAST}>
          <sphereGeometry args={[1.2, 10, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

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

      {/* Miss feedback, on the water where the ball came down */}
      {result && !result.hit && (
        <Billboard position={[result.landX, 2.4, 0]}>
          <Text fontSize={1.4} color="#111827" outlineWidth={0.07} outlineColor="#FFFFFF" anchorX="center" anchorY="middle">
            {`${result.dx < 0 ? 'Short' : 'Long'} by ${Math.abs(result.dx).toFixed(1)} m`}
          </Text>
        </Billboard>
      )}

      <Burst burst={burst} />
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

// ── Hit badge ───────────────────────────────────────────────────────────────

function HitBadge({ result }: { result: ShotResult }) {
  return (
    <div style={{ position: 'absolute', top: 16, left: 0, right: 0, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div
        key={result.id}
        className="ex-pop"
        role="status"
        style={{
          display: 'flex', alignItems: 'baseline', gap: 12, padding: '10px 20px', borderRadius: 24,
          background: '#fff', border: '1px solid #E5E7EB', boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
        }}
      >
        <span style={{ fontSize: 22, fontWeight: 700, color: '#15803D' }}>Hit!</span>
        <span className="ex-mono" style={{ fontSize: 14, color: '#111827' }}>
          v₀ = {fmt(result.v0)} m/s · θ = {fmt(result.angleDeg, 0)}°
        </span>
      </div>
    </div>
  )
}

// ── Describe-a-scenario input ────────────────────────────────────────────────

const EXAMPLES = [
  'A ball rolls off a 15 m table at 4 m/s',
  'Kick a ball at 20 m/s, 35° up, off a 30 m cliff toward a boat 50 m away',
]
const NOT_A_LAUNCH = "That doesn't sound like a launch. Try describing how fast, what angle, and from how high."

interface Understood { summary: string; assumptions: string[]; clamped: string[] }
type ScenarioResult =
  | ({ ok: true } & Understood)
  | { ok: false; message: string }

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

function SparkleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="#8B5CF6" aria-hidden>
      <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  )
}

function ScenarioInput({ onSubmit }: { onSubmit: (text: string) => Promise<ScenarioResult> }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [exIdx, setExIdx] = useState(0)
  const [outcome, setOutcome] = useState<ScenarioResult | null>(null)

  useEffect(() => {
    const id = setInterval(() => setExIdx(i => (i + 1) % EXAMPLES.length), 4000)
    return () => clearInterval(id)
  }, [])

  async function submit() {
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    setOutcome(null)
    const res = await onSubmit(t)
    setBusy(false)
    setOutcome(res)
    if (res.ok) setText('')
  }

  return (
    <div style={{
      position: 'absolute', left: 12, right: 12, bottom: 92,
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, pointerEvents: 'none',
    }}>
      {outcome && (
        <div style={{
          pointerEvents: 'auto', maxWidth: 520, display: 'flex', gap: 10, alignItems: 'flex-start',
          padding: '8px 12px', borderRadius: 16, background: 'rgba(255,255,255,0.96)',
          border: '1px solid #E5E7EB', boxShadow: SURFACE_SHADOW,
        }}>
          <div style={{ fontSize: 13, color: '#111827' }}>
            {outcome.ok ? (
              <>
                <div style={{ fontWeight: 600 }}>Understood: {outcome.summary}</div>
                {outcome.assumptions.length > 0 && (
                  <div style={{ fontSize: 11, color: '#6B7280', marginTop: 2 }}>{outcome.assumptions.join(' · ')}</div>
                )}
                {outcome.clamped.length > 0 && (
                  <div style={{ fontSize: 11, color: '#B45309', marginTop: 2 }}>Adjusted: {outcome.clamped.join('; ')}</div>
                )}
              </>
            ) : (
              <span style={{ color: '#6B7280' }}>{outcome.message}</span>
            )}
          </div>
          <button
            onClick={() => setOutcome(null)}
            aria-label="Dismiss"
            style={{ border: 'none', background: 'transparent', color: '#9CA3AF', fontSize: 16, lineHeight: 1, cursor: 'pointer' }}
          >×</button>
        </div>
      )}
      <form
        onSubmit={e => { e.preventDefault(); void submit() }}
        style={{
          pointerEvents: 'auto', width: '100%', maxWidth: 520, display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 6px 6px 14px', borderRadius: 28, background: 'rgba(255,255,255,0.96)',
          border: '1px solid #E5E7EB', boxShadow: SURFACE_SHADOW,
        }}
      >
        <SparkleIcon />
        <input
          value={text}
          onChange={e => setText(e.target.value)}
          disabled={busy}
          maxLength={300}
          placeholder={EXAMPLES[exIdx]}
          aria-label="Describe a launch scenario"
          style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 14, color: '#111827' }}
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          aria-label="Set up scenario"
          style={{
            width: 36, height: 36, borderRadius: 18, border: 'none', background: '#111827', color: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
            opacity: busy || !text.trim() ? 0.5 : 1, cursor: busy ? 'default' : 'pointer',
          }}
        >
          {busy ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round">
              <path d="M12 3a9 9 0 1 0 9 9">
                <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite" />
              </path>
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          )}
        </button>
      </form>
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

  const [view, setView] = useState<View>('3d')
  const [showVectors, setShowVectors] = useState(false)

  // Goal: a boat at a random 20–45 m (client-only component, so Math.random is safe here).
  const [boatX, setBoatX] = useState(() => randomBoatX())
  const [result, setResult] = useState<ShotResult | null>(null)
  const [burst, setBurst] = useState<BurstInfo | null>(null)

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
    if (simStatus === 'idle') { setLive(null); setReadout(null); setResult(null) }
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
      setResult(null)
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
    const landX = range(landParams)
    const dx = landX - boatX
    const hit = Math.abs(dx) <= HIT_RADIUS
    const id = Date.now()
    setResult({ id, landX, dx, hit, v0: landParams.v0, angleDeg: landParams.angleDeg })
    setBurst({ id, x: landX, hit })
  }, [boatX])

  const handleNewBoat = useCallback(() => {
    setBoatX(prev => randomBoatX(prev))
    setResult(null)
    setBurst(null)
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
      setResult(null)
      setSimStatus('flying')
    } else {
      setSimStatus('idle')
    }
  }

  // Describe-a-scenario: ask the server to translate text → SI values, then tween
  // v0/θ/h0 from the current values so the cannon turns, the cliff grows and the
  // path reshapes. Never auto-launches; the student presses play.
  const paramsRef = useRef(params)
  paramsRef.current = params
  const tweenRef = useRef(0)
  useEffect(() => () => cancelAnimationFrame(tweenRef.current), [])

  const applyScenario = useCallback(async (text: string): Promise<ScenarioResult> => {
    let data: {
      params?: { v0: number; angleDeg: number; h0: number }
      targetDistance?: number; assumptions?: string[]; clamped?: string[]; unsupported?: string
    }
    try {
      const res = await fetch('/api/sim/parse', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId: 105, text }),
      })
      if (!res.ok) throw new Error(String(res.status))
      data = await res.json()
    } catch {
      return { ok: false, message: "Couldn't read that one. Check your connection and try again." }
    }
    if (data.unsupported || !data.params) return { ok: false, message: NOT_A_LAUNCH }

    const to = data.params
    const from = paramsRef.current
    // Reset the shot so the new setup starts from idle.
    setSimStatus('idle'); setResult(null); setBurst(null)

    cancelAnimationFrame(tweenRef.current)
    const start = performance.now()
    const step = (now: number) => {
      const k = easeInOut(Math.min(1, (now - start) / 500))
      setParams(prev => ({
        ...prev,
        v0: from.v0 + (to.v0 - from.v0) * k,
        angleDeg: from.angleDeg + (to.angleDeg - from.angleDeg) * k,
        h0: from.h0 + (to.h0 - from.h0) * k,
      }))
      if (k < 1) tweenRef.current = requestAnimationFrame(step)
      else if (data.targetDistance !== undefined) setBoatX(data.targetDistance) // shadows rebake on boat move, so jump once at the end
    }
    tweenRef.current = requestAnimationFrame(step)

    return {
      ok: true,
      summary: `${fmt(to.v0)} m/s · ${fmt(to.angleDeg, 0)}° · ${fmt(to.h0)} m`,
      assumptions: data.assumptions ?? [],
      clamped: data.clamped ?? [],
    }
  }, [setParams, setSimStatus])

  const arrowReadout = useMemo<Readout | null>(() => {
    if (!showVectors && simStatus !== 'paused') return null
    if (readout) return readout
    if (live) return live
    return { t: 0, ...positionAt(params, 0), ...velocityAt(params, 0) }
  }, [showVectors, simStatus, readout, live, params])

  return (
    <div style={{ position: 'absolute', inset: 0, background: HORIZON }}>
      {/* Three.js canvas */}
      <Canvas
        camera={{ position: [60, 40, 120], fov: CAM_FOV, near: 0.1, far: 3000 }}
        shadows={enableShadows ? 'soft' : false}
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
          view={view}
          boatX={boatX}
          result={result}
          burst={burst}
        />
      </Canvas>

      {simStatus === 'paused' && readout && <PausedHint readout={readout} />}
      {result?.hit && <HitBadge result={result} />}

      <ScenarioInput onSubmit={applyScenario} />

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
            className="ex-btn ex-pill"
            onClick={handleNewBoat}
            style={{
              height: 40, padding: '0 16px', borderRadius: 20, background: '#fff',
              border: '1px solid #E5E7EB', color: '#111827', fontSize: 14, fontWeight: 500,
            }}
          >
            New boat
          </button>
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
