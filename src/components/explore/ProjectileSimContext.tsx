'use client'

import {
  createContext, useContext, useMemo, useState,
  type Dispatch, type ReactNode, type SetStateAction,
} from 'react'
import { validateParams, positionAt, velocityAt, type ProjectileParams } from '@/lib/sims/projectile'

// Why a context (and not page state or a global store)?
// The simulation clock lives in a ref inside the react-three-fiber frame loop so
// it never triggers renders. The info panel (a sibling of the 3D scene, on the
// other side of a dynamic() import) still needs params and the current t/x/y/vx/vy.
// A provider mounted by the page gives both sides ONE source of truth without
// prop-drilling through the dynamic boundary, and `live` is a throttled snapshot
// pushed from the frame loop (~30 Hz), so the panel stays smooth without
// re-rendering every frame. A module-level store would leak state across lessons.

export type SimStatus = 'idle' | 'flying' | 'paused' | 'landed'
export interface Readout { t: number; x: number; y: number; vx: number; vy: number }

type LaunchSettings = Pick<ProjectileParams, 'v0' | 'angleDeg' | 'h0'>
const FALLBACK: LaunchSettings = { v0: 20, angleDeg: 45, h0: 0 }

interface ProjectileSim {
  params: ProjectileParams
  setParams: Dispatch<SetStateAction<ProjectileParams>>
  simStatus: SimStatus
  setSimStatus: (s: SimStatus) => void
  /** Latest snapshot from the running simulation; null until the ball has moved. */
  live: Readout | null
  setLive: (r: Readout | null) => void
}

const Ctx = createContext<ProjectileSim | null>(null)

export function ProjectileSimProvider({
  initial, children,
}: { initial?: LaunchSettings; children: ReactNode }) {
  const [params, setParams] = useState<ProjectileParams>(
    () => validateParams({ ...(initial ?? FALLBACK), g: 9.8 }).params,
  )
  const [simStatus, setSimStatus] = useState<SimStatus>('idle')
  const [live, setLive] = useState<Readout | null>(null)

  const value = useMemo(
    () => ({ params, setParams, simStatus, setSimStatus, live, setLive }),
    [params, simStatus, live],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useProjectileSim(): ProjectileSim {
  const v = useContext(Ctx)
  if (!v) throw new Error('useProjectileSim must be used inside <ProjectileSimProvider>')
  return v
}

/** The live readout, or the t = 0 state implied by the current params. */
export function useCurrentReadout(): Readout {
  const { params, live } = useProjectileSim()
  return live ?? { t: 0, ...positionAt(params, 0), ...velocityAt(params, 0) }
}

/** toFixed that never prints "-0.0". */
export function fmt(v: number, digits = 1): string {
  const s = v.toFixed(digits)
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s
}
