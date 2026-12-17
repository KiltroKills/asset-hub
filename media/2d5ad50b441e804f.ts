// pose-picker.ts: the "Pick a pose" sheet film, a pure function of time.
//
// The superbot phone thread with its Pick a pose sheet open: a finger drags through Standing,
// taps Sitting, taps Kneeling, scrolls, and returns to Standing so the last frame is the first.
// window.seek(t) paints the instant t (seconds) and holds no state between calls, so the film
// renders frame by frame in any order (motion-reel's render.mjs) and also plays live in a page.
// Geometry is in capture px of the 736 x 1600 source screenshot; s scales it to the stage.
import { indicator, PRESETS, spring } from './motion'

type Tab = 'Standing' | 'Sitting' | 'Kneeling'
export {} // a module, so 'declare global' applies

declare global {
  interface Window {
    seek: (t: number) => Promise<void>
    __RENDER__?: boolean
    __DUR__?: number
    /** Standalone builds inline every pose image: slug -> data URL. */
    __POSE_ASSETS__?: Record<string, string>
  }
}

// The top 3 pose categories Superbot users ask for (Grafana, Dec 2026), each tab's cut-out
// poses ordered by X likes.
const CATS: Record<Tab, readonly string[]> = {
  Standing: [
    'over-the-shoulder',
    'coy-lean',
    'playful-pop',
    'overhead-curve',
    'hands-at-hips',
    'hip-shift',
    'wide-stance-arms-out',
    'standing-arms-crossed',
    'side-turn',
    'hands-at-collarbone',
    'relaxed-stance',
    'side-lunge',
    'standing-phone-selfie',
    'arched-back-standing',
    'bent-over',
  ],
  Sitting: [
    'side-sit',
    'seated-twist',
    'wide-sit',
    'open-sit',
    'knee-hug',
    'forward-fold-seated',
    'seated-floor-back-lean',
    'chair-sit-legs-crossed',
    'seated-hands-behind-head',
    'supported-lean',
    'floor-splits',
  ],
  Kneeling: [
    'on-all-fours',
    'wide-kneel',
    'rear-kneel-heel-sit',
    'kneeling-stretch',
    'arched-kneel',
    'kneeling-arms-crossed',
    'kneeling-lean-forward',
    'kneeling-torso-twist',
    'overhead-sit',
    'open-lean',
    'kneeling-arm-stretch',
    'counter-perch',
    'one-knee-kneel',
    'half-kneel',
    'arched-stretch',
    'kneeling-over-shoulder-selfie',
  ],
}
const TABS: readonly Tab[] = ['Standing', 'Sitting', 'Kneeling']

// segmented control: capsule track, even inset on every side, three equal segments
const SEG = { x: 83, y: 492, w: 570, h: 52, border: 1.5, pad: 5 } as const
const SEG_IN_X0 = SEG.x + SEG.border + SEG.pad
const SEG_IN_X1 = SEG.x + SEG.w - SEG.border - SEG.pad
const SEG_CELL = (SEG_IN_X1 - SEG_IN_X0) / 3
const PILL_H = SEG.h - 2 * (SEG.border + SEG.pad)
const TAB_X = {} as Record<Tab, [number, number]>
const LABEL_CX = {} as Record<Tab, number>
TABS.forEach((t, i) => {
  TAB_X[t] = [SEG_IN_X0 + i * SEG_CELL, SEG_IN_X0 + (i + 1) * SEG_CELL]
  LABEL_CX[t] = SEG_IN_X0 + (i + 0.5) * SEG_CELL
})

// the stage keeps the film's 1080 x 2348 shape and fits the window (render.mjs opens it at exactly that size)
const W = Math.min(window.innerWidth, (window.innerHeight * 1080) / 2348)
const H = (W * 2348) / 1080
const s = W / 736 // capture px -> stage px
// transparency checkerboard behind each cut-out pose: #EFEFEF / #FFFFFF squares, whole stage px
document.documentElement.style.setProperty('--q', Math.max(4, Math.round(10 * s)) + 'px')
const px = (v: number): string => v * s + 'px'
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T
const poseUrl = (slug: string): string => window.__POSE_ASSETS__?.[slug] ?? 'assets/poses-alpha/' + slug + '.png'

const stage = $('stage')
stage.style.width = W + 'px'
stage.style.height = H + 'px'
const bg = $<HTMLImageElement>('bg')
bg.style.width = W + 'px'
bg.style.height = 1600 * s + 'px'

// sheet geometry, measured off the capture
const SH = { x: 37.5, y: 351.5, w: 661, h: 1015, r: 30 } as const
const sheet = $('sheet')
Object.assign(sheet.style, {
  left: px(SH.x), top: px(SH.y), width: px(SH.w), height: px(SH.h), borderRadius: px(SH.r),
  background: '#131315', border: 1.3 * s + 'px solid #3E3E40',
})
const rel = (x: number, y: number): [number, number] => [x - SH.x - 1.3, y - SH.y - 1.3]
{
  const [x, y] = rel(83, 418)
  Object.assign($('title').style, {
    left: px(x), top: px(y), fontSize: px(31), fontWeight: '400', color: '#EDEDEF',
    letterSpacing: -0.2 * s + 'px', lineHeight: px(40),
  })
}
{
  const [x, y] = rel(595, 409)
  Object.assign($('close').style, { left: px(x), top: px(y), width: px(58), height: px(58), borderRadius: '50%', background: '#1E1E21' })
  Object.assign(($('xicon') as unknown as SVGElement).style, { position: 'absolute', left: px(14), top: px(14), width: px(30), height: px(30) })
}
const seg = $('seg')
{
  const [x, y] = rel(SEG.x, SEG.y)
  Object.assign(seg.style, {
    left: px(x), top: px(y), width: px(SEG.w), height: px(SEG.h), borderRadius: px(SEG.h / 2),
    boxSizing: 'border-box', border: SEG.border * s + 'px solid #3F3E43', background: '#111113',
  })
}
const pill = $('pill')
Object.assign(pill.style, { top: px(SEG.pad), height: px(PILL_H), borderRadius: px(PILL_H / 2), background: '#2C2C2F' })
const labels = {} as Record<Tab, HTMLDivElement>
for (const t of TABS) {
  const d = document.createElement('div')
  d.textContent = t
  d.className = 'abs'
  Object.assign(d.style, {
    top: px((SEG.h - 2 * SEG.border - 30) / 2), width: px(200), left: px(LABEL_CX[t] - SEG.x - SEG.border - 100),
    textAlign: 'center', fontSize: px(23), fontWeight: '400', lineHeight: px(30),
  })
  seg.appendChild(d)
  labels[t] = d
}

const CLIP_TOP = 557
const CLIP_BOTTOM = SH.y + SH.h
{
  const [, y] = rel(SH.x + 1.3, CLIP_TOP)
  Object.assign($('clip').style, { left: '0px', top: px(y), width: '100%', height: px(CLIP_BOTTOM - CLIP_TOP), overflow: 'hidden' })
}
const COLS = [85, 280, 475] as const
const CW = 176.5
const CH = 235.5
const PITCH = 255
const FIRST = 575
const content = {} as Record<Tab, HTMLDivElement>
const maxScroll = {} as Record<Tab, number>
const imgs: HTMLImageElement[] = []
for (const t of TABS) {
  const c = document.createElement('div')
  c.className = 'tabcontent'
  $('clip').appendChild(c)
  content[t] = c
  CATS[t].forEach((slug, i) => {
    const card = document.createElement('div')
    card.className = 'card'
    const [x, y] = rel(COLS[i % 3], FIRST + Math.floor(i / 3) * PITCH)
    Object.assign(card.style, { left: px(x), top: px(y - (CLIP_TOP - SH.y - 1.3)), width: px(CW), height: px(CH), borderRadius: px(11) })
    const im = new Image()
    im.src = poseUrl(slug)
    imgs.push(im)
    card.appendChild(im)
    c.appendChild(card)
  })
  const rows = Math.ceil(CATS[t].length / 3)
  maxScroll[t] = Math.max(0, FIRST - CLIP_TOP + rows * PITCH - (PITCH - CH) + 46 - (CLIP_BOTTOM - CLIP_TOP))
}
const finger = $('finger')
Object.assign(finger.style, {
  width: px(50), height: px(50), marginLeft: px(-25), marginTop: px(-25), background: 'rgba(96,96,106,0.42)',
  border: 2.2 * s + 'px solid rgba(255,255,255,0.85)', boxShadow: '0 0 ' + px(8) + ' rgba(0,0,0,0.30)',
})

// ---- timeline --------------------------------------------------------------
const DUR = 13.5
interface Tap { tab: Tab; down: number; up: number }
interface Drag { tab: Tab; t0: number; t1: number; x: number; y: number; dist: number; lam?: number; land?: number }
const TAPS: readonly Tap[] = [
  { tab: 'Sitting', down: 3.0, up: 3.14 },
  { tab: 'Kneeling', down: 6.9, up: 7.04 },
  { tab: 'Standing', down: 12.0, up: 12.14 },
]
type Active = readonly [time: number, tab: Tab]
const ACTIVE: readonly Active[] = [[0, 'Standing'], ...TAPS.map((k): Active => [k.up, k.tab])]
const DRAGS: readonly Drag[] = [
  { tab: 'Standing', t0: 0.45, t1: 1.25, x: 368, y: 1150, dist: 260, lam: 3.5 },
  { tab: 'Sitting', t0: 3.85, t1: 4.55, x: 560, y: 1180, dist: 140, lam: 4 },
  { tab: 'Kneeling', t0: 7.75, t1: 8.35, x: 190, y: 1190, dist: 200, lam: 2.6 },
  { tab: 'Kneeling', t0: 9.9, t1: 10.5, x: 470, y: 760, dist: -200, land: 0 },
]

// each tab's scroll is reset to 0 when the tab becomes active (content is replaced)
function activationTime(tab: Tab, t: number): number {
  let last = -Infinity
  for (const [ta, name] of ACTIVE) if (ta <= t && name === tab) last = ta
  return last
}
// a drag is a quadratic pull while the finger is down, then an exponential fling; a drag with
// "land" picks its friction so the fling comes to rest exactly there
function scrollOf(tab: Tab, t: number): number {
  const since = activationTime(tab, t)
  let S = 0
  for (const g of DRAGS) {
    if (g.tab !== tab || g.t0 < since || g.t0 > t) continue
    const T = g.t1 - g.t0
    const u = Math.min(1, (t - g.t0) / T)
    const v = (2 * g.dist) / T
    const lam = g.land !== undefined ? Math.abs(v) / Math.abs(S + g.dist - g.land) : (g.lam ?? 1)
    const S0 = S
    if (t <= g.t1) S = S0 + g.dist * u * u
    else S = S0 + g.dist + (v / lam) * (1 - Math.exp(-lam * (t - g.t1)))
  }
  return Math.max(0, Math.min(maxScroll[tab], S))
}
function activeAt(t: number): Active {
  let a = ACTIVE[0]
  for (const k of ACTIVE) if (k[0] <= t) a = k
  return a
}
function prevActive(t: number): Active | null {
  let prev: Active | null = null
  let cur = ACTIVE[0]
  for (const k of ACTIVE)
    if (k[0] <= t) {
      prev = cur === k ? prev : cur
      cur = k
    }
  return prev
}
const clamp = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x))

interface Touch { x: number; y: number; a: number; sc: number }
function touchLook(t: number, down: number, up: number, x: number, y: number): Touch {
  const inA = clamp((t - down) / 0.07)
  const outA = 1 - clamp((t - up) / 0.18)
  const sc = 0.72 + 0.28 * spring(t - down, PRESETS.snappy.k, PRESETS.snappy.d) + 0.18 * clamp((t - up) / 0.18)
  return { x, y, a: Math.min(inA, outA), sc }
}
function fingerState(t: number): Touch | null {
  for (const k of TAPS) {
    if (t >= k.down - 0.02 && t <= k.up + 0.2) return touchLook(t, k.down, k.up, LABEL_CX[k.tab] + 6, 520)
  }
  for (const g of DRAGS) {
    if (t >= g.t0 - 0.02 && t <= g.t1 + 0.2) {
      const tt = Math.min(t, g.t1)
      const u = clamp((tt - g.t0) / (g.t1 - g.t0))
      return touchLook(t, g.t0, g.t1, g.x, g.y - g.dist * u * u)
    }
  }
  return null
}

const ready: Promise<void> = (async () => {
  await document.fonts.ready
  await Promise.all([bg, ...imgs].map((im) => im.decode().catch(() => {})))
})()

window.seek = async function seek(t: number): Promise<void> {
  await ready
  // pill + labels
  const stops: [number, number, number][] = [[0, ...TAB_X.Standing], ...TAPS.map((k): [number, number, number] => [k.up, ...TAB_X[k.tab]])]
  const { left, right } = indicator(t, stops)
  pill.style.left = px(left - SEG.x - SEG.border)
  pill.style.width = px(right - left)
  for (const name of TABS) {
    // label colour: brightness follows how much of the pill sits under it
    const [l, r] = TAB_X[name]
    const overlap = clamp((Math.min(r, right) - Math.max(l, left)) / (r - l))
    const g = Math.round(174 + (240 - 174) * overlap)
    labels[name].style.color = 'rgb(' + g + ',' + g + ',' + (g + 4 > 255 ? 255 : g + 4) + ')'
  }
  // content swap: the outgoing list pages out and the new one pages in, both opaque
  const [ta, cur] = activeAt(t)
  const prev = prevActive(t)
  for (const name of TABS) {
    content[name].style.opacity = '0'
    content[name].style.transform = 'none'
  }
  const dirOf = (a: Tab, b: Tab): number => Math.sign(TABS.indexOf(b) - TABS.indexOf(a)) || 1
  const p = ta === 0 ? 1 : spring(t - ta, PRESETS.default.k, PRESETS.default.d)
  const d = prev ? dirOf(prev[1], cur) : 1
  if (prev && ta > 0 && p < 0.999) {
    const c = content[prev[1]]
    c.style.opacity = '1'
    c.style.transform = 'translate(' + px(-d * p * SH.w) + ',' + px(-scrollOf(prev[1], ta - 1e-6)) + ')'
  }
  const c = content[cur]
  c.style.opacity = '1'
  c.style.transform = 'translate(' + px(d * (1 - p) * SH.w) + ',' + px(-scrollOf(cur, t)) + ')'
  // finger
  const f = fingerState(t)
  if (f && f.a > 0) {
    finger.style.display = 'block'
    finger.style.left = px(f.x)
    finger.style.top = px(f.y)
    finger.style.opacity = String(f.a)
    finger.style.transform = 'scale(' + f.sc + ')'
  } else finger.style.display = 'none'
}
window.__DUR__ = DUR

// live playback in a browser; render.mjs sets __RENDER__ and seeks frame by frame instead
if (!window.__RENDER__) {
  const t0 = performance.now()
  const loop = (): void => {
    void window.seek(((performance.now() - t0) / 1000) % DUR)
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
