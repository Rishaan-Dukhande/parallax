// mulberry32 — a fast, deterministic 32-bit PRNG.
// We intentionally avoid Math.random() so that generated positions (stars,
// galaxy dots) are identical on every render and match between server (SSR)
// and browser — no hydration mismatch.
export function mulberry32(seed: number) {
  return function next(): number {
    seed |= 0
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
