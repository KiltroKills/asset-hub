// motion.ts: closed-form springs and seeded noise for films that are a pure function of time, typed.
//
// The TypeScript port of the films' lib/motion.mjs (films/*/lib/motion.mjs, one file copied beside each film), line for
// line, so a film ported to TypeScript moves exactly as its rendered MP4 does:
//   spring(t, k = 170, d = 26)   unit-mass step response 0 -> 1 from rest at time t (s); 0 for t <= 0.
//   springVelocity(t, k, d)      its derivative.
//   track(t, keys, k, d)         keys [[time, value], ...]: one spring per change, retargets keep position and velocity.
//   indicator(t, stops, opts)    a tab indicator whose leading edge rides a stiff spring and trailing edge a soft one.
//   swapAlpha(t, tIn, tOut)      opacity of content inside a morphing container.
//   loopT(t, dur)                t wrapped into [0, dur), negatives included.
//   dampingRatio(k, d)           z = d / (2 sqrt k).
//   PRESETS                      {snappy, default, heavy, playful} -> {k, d}.
//   mulberry32(seed)             deterministic PRNG -> () => [0, 1). Never Math.random in a film.
//
// Why closed form: a film is painted by seek(t) at any t in any order (live, or frame by frame by the renderer), so
// nothing may integrate state frame to frame. See motion.mjs for the derivation of the three damping regimes.

export interface SpringParams {
  readonly k: number
  readonly d: number
}

export const PRESETS = Object.freeze({
  snappy: Object.freeze({ k: 320, d: 30 }), // z ~ 0.84: a hint of overshoot
  default: Object.freeze({ k: 170, d: 26 }), // z ~ 1.00: critically damped
  heavy: Object.freeze({ k: 90, d: 20 }), // z ~ 1.05: overdamped, slow to settle
  playful: Object.freeze({ k: 220, d: 14 }), // z ~ 0.47: visible bounce
}) satisfies Record<string, SpringParams>

// e^{-708} is the smallest normal double; past this decay exponent the residual is zero in every pixel.
const SETTLED_EXPONENT = 700

export function dampingRatio(k: number, d: number): number {
  return d / (2 * Math.sqrt(k))
}

// sin(u)/u, exact through u = 0.
function sinc(u: number): number {
  const u2 = u * u
  if (u2 < 1e-6) return 1 - (u2 / 6) * (1 - u2 / 20)
  return Math.sin(u) / u
}

// (1 - e^{-v})/v for v >= 0, exact through v = 0 (expm1 keeps small v accurate).
function oneMinusExpOver(v: number): number {
  if (v < 1e-8) return 1 - v / 2
  return -Math.expm1(-v) / v
}

// y = 1 - x(t) and s = e^{-at} S(t), so x = 1 - y and x' = k s. Caller guarantees t > 0 and finite.
function springCore(t: number, k: number, d: number): { y: number; s: number } {
  const a = d / 2
  const q = a * a - k
  if (q < 0) {
    if (a * t > SETTLED_EXPONENT) return { y: 0, s: 0 }
    const w = Math.sqrt(-q)
    const env = Math.exp(-a * t)
    const S = t * sinc(w * t)
    return { y: env * (Math.cos(w * t) + a * S), s: env * S }
  }
  if (q === 0) {
    if (a * t > SETTLED_EXPONENT) return { y: 0, s: 0 }
    const env = Math.exp(-a * t)
    return { y: env * (1 + a * t), s: env * t }
  }
  const h = Math.sqrt(q)
  const slow = k / (a + h)
  if (slow * t > SETTLED_EXPONENT) return { y: 0, s: 0 }
  const env = Math.exp(-slow * t)
  const fast = Math.exp(-2 * h * t)
  const S = t * oneMinusExpOver(2 * h * t)
  return { y: env * ((1 + fast) / 2 + a * S), s: env * S }
}

export function spring(t: number, k: number = PRESETS.default.k, d: number = PRESETS.default.d): number {
  if (t <= 0) return 0
  if (t === Infinity) return 1
  return 1 - springCore(t, k, d).y
}

export function springVelocity(t: number, k: number = PRESETS.default.k, d: number = PRESETS.default.d): number {
  if (t <= 0 || t === Infinity) return 0
  return k * springCore(t, k, d).s
}

export type Key = readonly [time: number, value: number]

export function track(t: number, keys: readonly Key[], k: number = PRESETS.default.k, d: number = PRESETS.default.d): number {
  let v = keys[0][1]
  for (let i = 1; i < keys.length; i++) {
    const delta = keys[i][1] - keys[i - 1][1]
    if (delta !== 0) v += delta * spring(t - keys[i][0], k, d)
  }
  return v
}

const INDICATOR_LEAD: SpringParams = PRESETS.snappy
const INDICATOR_TRAIL: SpringParams = Object.freeze({ k: 140, d: 22 })

export type Stop = readonly [time: number, left: number, right: number]

export function indicator(
  t: number,
  stops: readonly Stop[],
  opts: { lead?: SpringParams; trail?: SpringParams } = {},
): { left: number; right: number } {
  const lead = opts.lead ?? INDICATOR_LEAD
  const trail = opts.trail ?? INDICATOR_TRAIL
  let left = stops[0][1]
  let right = stops[0][2]
  for (let i = 1; i < stops.length; i++) {
    const [ti, l1, r1] = stops[i]
    const [, l0, r0] = stops[i - 1]
    const dir = Math.sign(l1 + r1 - (l0 + r0))
    const leftP = dir > 0 ? trail : lead
    const rightP = dir < 0 ? trail : lead
    if (l1 !== l0) left += (l1 - l0) * spring(t - ti, leftP.k, leftP.d)
    if (r1 !== r0) right += (r1 - r0) * spring(t - ti, rightP.k, rightP.d)
  }
  return { left: Math.min(left, right), right: Math.max(left, right) }
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const smoothstep = (x: number): number => {
  const c = clamp01(x)
  return c * c * (3 - 2 * c)
}

const SWAP_DELAY = 0.06
const SWAP_IN = 0.14
const SWAP_LEAD = 0.06
const SWAP_OUT = 0.1

export function swapAlpha(t: number, tIn: number, tOut: number = Infinity): number {
  const fadeIn = smoothstep((t - tIn - SWAP_DELAY) / SWAP_IN)
  const fadeOut = tOut === Infinity ? 1 : smoothstep((tOut - SWAP_LEAD - t) / SWAP_OUT)
  return Math.min(fadeIn, fadeOut)
}

export function loopT(t: number, dur: number): number {
  return ((t % dur) + dur) % dur
}

/** mulberry32: 32-bit state, one add and three xorshift-multiplies per draw. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0
    let z = state
    z = Math.imul(z ^ (z >>> 15), z | 1)
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}
