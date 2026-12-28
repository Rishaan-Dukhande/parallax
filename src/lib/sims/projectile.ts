// Pure physics — no React, no DOM.

export interface ProjectileParams {
  v0: number       // launch speed  m/s   range 0–100
  angleDeg: number // launch angle  °     range 0–90 (above horizontal)
  h0: number       // initial height m    range 0–200
  g: number        // gravitational acceleration m/s² — always 9.8, not user-editable
}

export interface ValidationResult {
  ok: boolean
  params: ProjectileParams
  errors: string[]
}

/** Clamps all fields to safe ranges. g is always forced to 9.8 regardless of input. */
export function validateParams(raw: ProjectileParams): ValidationResult {
  const errors: string[] = []

  let v0 = raw.v0
  if (!isFinite(v0) || v0 < 0)  { v0 = 0;   errors.push('v0 clamped to 0') }
  else if (v0 > 100)             { v0 = 100; errors.push('v0 clamped to 100') }

  let angleDeg = raw.angleDeg
  if (!isFinite(angleDeg) || angleDeg < 0)  { angleDeg = 0;  errors.push('angle clamped to 0°') }
  else if (angleDeg > 90)                   { angleDeg = 90; errors.push('angle clamped to 90°') }

  let h0 = raw.h0
  if (!isFinite(h0) || h0 < 0)  { h0 = 0;   errors.push('h0 clamped to 0') }
  else if (h0 > 200)             { h0 = 200; errors.push('h0 clamped to 200') }

  return { ok: errors.length === 0, params: { v0, angleDeg, h0, g: 9.8 }, errors }
}

/** x(t) = v₀ₓ·t,  y(t) = h₀ + v₀ᵧ·t − ½g·t² */
export function positionAt(p: ProjectileParams, t: number): { x: number; y: number } {
  const rad = p.angleDeg * (Math.PI / 180)
  return {
    x: p.v0 * Math.cos(rad) * t,
    y: p.h0 + p.v0 * Math.sin(rad) * t - 0.5 * p.g * t * t,
  }
}

/** vx(t) = v₀ₓ (constant),  vy(t) = v₀ᵧ − g·t */
export function velocityAt(p: ProjectileParams, t: number): { vx: number; vy: number } {
  const rad = p.angleDeg * (Math.PI / 180)
  return {
    vx: p.v0 * Math.cos(rad),
    vy: p.v0 * Math.sin(rad) - p.g * t,
  }
}

/**
 * Time the projectile is in the air.
 * Solve y(t) = 0: h₀ + v₀ᵧ·t − ½g·t² = 0
 * → t = (v₀ᵧ + √(v₀ᵧ² + 2·g·h₀)) / g   (positive root)
 */
export function flightTime(p: ProjectileParams): number {
  if (p.g === 0) return 0
  const v0y = p.v0 * Math.sin(p.angleDeg * (Math.PI / 180))
  const disc = v0y * v0y + 2 * p.g * p.h0
  if (disc < 0) return 0
  return (v0y + Math.sqrt(disc)) / p.g
}

/** Horizontal distance at landing. */
export function range(p: ProjectileParams): number {
  const v0x = p.v0 * Math.cos(p.angleDeg * (Math.PI / 180))
  return v0x * flightTime(p)
}

/**
 * Peak height reached.
 * vy = 0 at t_peak = v₀ᵧ / g. If v₀ᵧ ≤ 0 (angle = 0), peak is at t = 0.
 */
export function maxHeight(p: ProjectileParams): number {
  const v0y = p.v0 * Math.sin(p.angleDeg * (Math.PI / 180))
  if (v0y <= 0) return p.h0
  const tPeak = v0y / p.g
  return p.h0 + v0y * tPeak - 0.5 * p.g * tPeak * tPeak
}

/** Evenly-spaced positions from t = 0 to t = flightTime. */
export function trajectory(p: ProjectileParams, steps = 200): { x: number; y: number }[] {
  const ft = flightTime(p)
  if (ft <= 0) return [{ x: 0, y: p.h0 }]
  return Array.from({ length: steps + 1 }, (_, i) => positionAt(p, (i / steps) * ft))
}
