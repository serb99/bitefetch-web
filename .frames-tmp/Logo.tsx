import React from 'react';
import { useEffect, useId, useState } from 'react'

type LogoProps = {
  size?: number
  /** When true (hover), the mascot plays its cartoon getaway: wind-up, zip off in a puff of smoke, come back. */
  running?: boolean
  /** When true (hover; the home page hero), the mascot pulls a fry out of its own box and eats it in three bites. */
  eating?: boolean
}

type Point = { x: number; y: number }

const STRIDES_PER_SECOND = 2.6
/** Phase used for the still pose: mid-stride, front leg out, back leg kicked up. */
const IDLE_PHASE = Math.PI / 2
/** Bottom-centre of the box; the body leans, squashes and wobbles around it. */
const PIVOT: Point = { x: 32, y: 52 }
const THIGH = 5.5
const SHIN = 5.5
const UPPER_ARM = 5
const FOREARM = 4.5

const FRIES = [
  { x: 15, y: 13, height: 24, angle: -16, pivotX: 18 },
  { x: 21.5, y: 7, height: 30, angle: -7, pivotX: 25 },
  { x: 36, y: 8, height: 30, angle: 8, pivotX: 39 },
  { x: 42.5, y: 14, height: 24, angle: 17, pivotX: 46 },
  { x: 28.8, y: 3, height: 34, angle: 0, pivotX: 32, bitten: true },
]
/** The bitten fry is the one left hanging in the air when the box zips off. */
const BITTEN = FRIES.find((fry) => fry.bitten)!

const INK = '#3A1A12'

// ---------- The getaway, one loop while hovered (seconds) ----------
const CYCLE = 2.8
const WINDUP_END = 0.45 // crouch, legs spin in place
const ZIP_END = 0.62 // stretch and shoot off to the right
const RETURN_START = 1.9 // skid back in from the left
const RETURN_END = 2.2 // then stand still until the loop restarts
const FRY_HANG_END = 0.8 // the fry hangs in mid-air ("uh oh"), then falls
const FRY_FALL_S = 0.32
const FRY_DROP = 48 // fry-space units from where it hung to the ground
const SMOKE_S = 1.2

const rad = (deg: number) => (deg * Math.PI) / 180
const n = (value: number) => Number(value.toFixed(2))
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeOut = (p: number) => 1 - (1 - p) ** 3
/** Moves `length` from `from` in direction `angle` (degrees, 0 = straight down, + = right). */
const limb = (from: Point, angle: number, length: number): Point => ({
  x: from.x + length * Math.sin(rad(angle)),
  y: from.y + length * Math.cos(rad(angle)),
})
const polyline = (...points: Point[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ')

/**
 * Every moving part of the mascot at a given time (null = standing still).
 * `strides` is how fast the legs go, `lean` the body tilt in degrees (+ = forward, - = back).
 */
function computePose(time: number | null, strides = STRIDES_PER_SECOND, lean = 6) {
  const running = time !== null
  const t = time ?? 0
  const phase = running ? t * 2 * Math.PI * strides : IDLE_PHASE

  // Body: bounces each footstep, leans, shakes from the effort, squashes on landing.
  const bob = running ? -1.6 * Math.abs(Math.sin(phase)) : 0
  const tilt = running ? lean + 3 * Math.sin(2 * phase + 0.6) + 0.9 * Math.sin(t * 2 * Math.PI * 9) : 4
  const squash = running ? 0.045 * Math.cos(2 * phase) : 0
  const sx = 1 + squash
  const sy = 1 - squash
  const bodyTransform =
    `translate(0 ${n(bob)}) rotate(${n(tilt)} ${PIVOT.x} ${PIVOT.y}) ` +
    `translate(${PIVOT.x} ${PIVOT.y}) scale(${n(sx)} ${n(sy)}) translate(${-PIVOT.x} ${-PIVOT.y})`

  // Same transform as `bodyTransform`, so the hips stay attached to the box.
  const toWorld = (x: number, y: number): Point => {
    const dx = (x - PIVOT.x) * sx
    const dy = (y - PIVOT.y) * sy
    const a = rad(tilt)
    return {
      x: PIVOT.x + dx * Math.cos(a) - dy * Math.sin(a),
      y: PIVOT.y + dx * Math.sin(a) + dy * Math.cos(a) + bob,
    }
  }

  // Legs: thigh swings around the hip; the knee folds up while the leg recovers forward.
  const legs = [
    { hip: { x: 27, y: 50 }, phase: phase + Math.PI },
    { hip: { x: 37, y: 50 }, phase },
  ].map((leg) => {
    const hip = toWorld(leg.hip.x, leg.hip.y)
    const thigh = 32 * Math.sin(leg.phase)
    const shin = thigh - (20 + 55 * Math.max(0, Math.cos(leg.phase)))
    const knee = limb(hip, thigh, THIGH)
    const foot = limb(knee, shin, SHIN)
    return { path: polyline(hip, knee, foot), hip, foot, shoeAngle: -shin * 0.7 }
  })

  // Arms (in body space): bent at the elbow, fists pumping up and down out to the sides.
  const arms = [
    { shoulder: { x: 15.5, y: 40 }, side: -1, phase },
    { shoulder: { x: 48.4, y: 40 }, side: 1, phase: phase + Math.PI },
  ].map((arm) => {
    const swing = 22 * Math.sin(arm.phase)
    const upper = arm.side * (35 + swing)
    const fore = arm.side * (145 - swing)
    const elbow = limb(arm.shoulder, upper, UPPER_ARM)
    const hand = limb(elbow, fore, FOREARM)
    return { path: polyline(arm.shoulder, elbow, hand), hand }
  })

  // Fries: each one sways and bounces a beat behind the box, so they look loose.
  const fries = FRIES.map((fry, i) => {
    const sway = running ? 6 * Math.sin(2 * phase + i * 1.3) : 0
    const jump = running ? -1.8 * Math.abs(Math.sin(phase + 0.9 + i * 0.35)) : 0
    return {
      ...fry,
      transform: `translate(0 ${n(jump)}) rotate(${n(fry.angle + sway)} ${fry.pivotX} 34)`,
    }
  })

  // Sweat drops flung off either side of the box.
  const sweat = running
    ? [
        { from: { x: 55, y: 30 }, dir: 1, offset: 0 },
        { from: { x: 9, y: 30 }, dir: -1, offset: 0.5 },
      ].map((drop) => {
        const s = (t * 1.6 + drop.offset) % 1
        return {
          x: n(drop.from.x + drop.dir * 9 * s),
          y: n(drop.from.y - 8 * s + 10 * s * s),
          opacity: n(1 - s),
          angle: n(drop.dir * 35 * s),
        }
      })
    : []

  // Straining face trembles slightly.
  const faceShake = running ? n(0.35 * Math.sin(t * 2 * Math.PI * 14)) : 0

  return { running, bodyTransform, legs, arms, fries, sweat, faceShake }
}

type Puff = { x: number; y: number; r: number; opacity: number }

/** Little dust clouds kicked out behind the feet (wind-up and skid). */
function dustPuffs(t: number): Puff[] {
  return [0, 1, 2].map((i) => {
    const s = (t * 4 + i / 3) % 1
    return { x: n(22 - 16 * s), y: n(60 - 5 * s), r: n(1.5 + 3 * s), opacity: n(0.9 * (1 - s)) }
  })
}

// The cloud left in the mascot's outline: offsets from the body's centre and full-grown radius.
const SMOKE_PUFFS = [
  { dx: -9, dy: 6, r: 7 },
  { dx: 0, dy: -4, r: 9 },
  { dx: 9, dy: 5, r: 7.5 },
  { dx: -2, dy: 13, r: 6.5 },
  { dx: 6, dy: -15, r: 5.5 },
  { dx: -11, dy: -8, r: 5.5 },
  { dx: 12, dy: -6, r: 5 },
]

/** The whole getaway at time `t` (seconds since the hover started). */
function computeGetaway(t: number) {
  const c = t % CYCLE

  // The mascot itself: where it is, how stretched, how visible, and how its body moves.
  let pose = computePose(null)
  let x = 0
  let sx = 1
  let sy = 1
  let opacity = 1
  let legBlur = false
  let dust: Puff[] = []

  if (c < WINDUP_END) {
    // Crouch and lean back, legs spinning in place
    const p = easeOut(c / WINDUP_END)
    pose = computePose(t, 9, -9 * p)
    x = -4 * p
    sy = 1 - 0.07 * p
    legBlur = true
    dust = dustPuffs(t)
  } else if (c < ZIP_END) {
    // Stretch like rubber and shoot off to the right
    const q = (c - WINDUP_END) / (ZIP_END - WINDUP_END)
    pose = computePose(t, 12, 22)
    x = -4 + 124 * q * q
    sx = 1 + 0.9 * q
    sy = 0.93 - 0.3 * q
    opacity = 1 - q
    legBlur = true
  } else if (c < RETURN_START) {
    opacity = 0 // gone
  } else if (c < RETURN_END) {
    // Skid back in from the left, leaning back to brake
    const r = (c - RETURN_START) / (RETURN_END - RETURN_START)
    pose = computePose(t, 9 * (1 - r) + 1, -14 * (1 - r))
    x = -80 * (1 - easeOut(r))
    opacity = clamp01(r * 3)
    legBlur = r < 0.6
    dust = dustPuffs(t)
  } else {
    // Standing again, with a small squash as it settles
    const s = clamp01((c - RETURN_END) / 0.25)
    sy = 1 - 0.06 * Math.sin(Math.PI * s)
    sx = 1 + 0.04 * Math.sin(Math.PI * s)
  }

  const mascotTransform =
    `translate(${n(x)} 0) translate(${PIVOT.x} ${PIVOT.y}) scale(${n(sx)} ${n(sy)}) ` +
    `translate(${-PIVOT.x} ${-PIVOT.y})`

  // Speed streaks: drawn behind the box while it zips, then they retract and fade
  let streaks: { x1: number; x2: number; y: number; opacity: number }[] = []
  if (c >= WINDUP_END && c < ZIP_END + 0.18) {
    const zipping = c < ZIP_END
    const q = zipping ? (c - WINDUP_END) / (ZIP_END - WINDUP_END) : 1
    const tail = zipping ? 0 : (c - ZIP_END) / 0.18
    const front = -4 + 124 * q * q + 10
    streaks = [28, 38, 48].map((y, i) => ({
      x1: n(8 + i * 3 + (front - 8) * tail),
      x2: n(front),
      y,
      opacity: n(1 - tail),
    }))
  }

  // The bitten fry stays behind: hangs, wobbles, drops, bounces once, lies there, fades
  let droppedFry: { transform: string; opacity: number } | null = null
  if (c >= WINDUP_END && c < RETURN_START) {
    const cx = BITTEN.x + 3.25
    const cy = BITTEN.y + BITTEN.height / 2
    let dy = 0
    let rot: number
    let fade = 1
    if (c < FRY_HANG_END) {
      rot = 5 * Math.sin((c - WINDUP_END) * 30)
    } else if (c < FRY_HANG_END + FRY_FALL_S) {
      const s = (c - FRY_HANG_END) / FRY_FALL_S
      dy = FRY_DROP * s * s // gravity: slow at first, fast at the end
      rot = 90 * s
    } else {
      const b = clamp01((c - FRY_HANG_END - FRY_FALL_S) / 0.2)
      dy = FRY_DROP - 10 * 4 * b * (1 - b) // one small bounce
      rot = 90 + 12 * Math.sin(Math.PI * b)
      fade = 1 - clamp01((c - 1.6) / 0.3)
    }
    droppedFry = { transform: `translate(0 ${n(dy)}) rotate(${n(rot)} ${n(cx)} ${n(cy)})`, opacity: n(fade) }
  }

  // Smoke cloud in the shape of the mascot, puffing up and drifting away
  let smoke: Puff[] = []
  const s = (c - WINDUP_END + 0.03) / SMOKE_S
  if (s >= 0 && s <= 1) {
    const grow = 0.35 + 0.75 * easeOut(clamp01(s * 2.5))
    const fade = Math.min(1, s * 10) * (1 - s) ** 1.4
    smoke = SMOKE_PUFFS.map((puff, i) => ({
      x: n(30 + puff.dx - 5 * s),
      y: n(40 + puff.dy - 7 * s - (i % 2) * 2 * s),
      r: n(puff.r * grow),
      opacity: n(fade),
    }))
  }

  return {
    pose,
    mascotTransform,
    mascotOpacity: n(opacity),
    legBlur,
    hideBittenFry: c >= WINDUP_END && c < RETURN_START,
    dust,
    streaks,
    droppedFry,
    smoke,
    eat: null as EatScene | null,
  }
}

// ---------- Eating his own fries (the home page hero), one loop while hovered (seconds) ----------
// Body space = the space of the arms (inside bodyTransform, outside the 0.88 face/fries scale):
// a face/fries point (x, y) is at (3.8 + 0.88x, -1 + 0.88y) here.

type Mouth = 'smile' | 'open' | 'chew' | 'happy'
type EatScene = {
  mouth: Mouth
  chew: number // -1..1, the chewing wiggle
  /** The fry in his hand (body space): the hand is at (x, y), the fry points along `angle` (degrees). */
  held: { x: number; y: number; angle: number; length: number; bitten: boolean } | null
  /** The box fry he takes: 0 = gone (in his hand / eaten), 1 = in the box; in between = growing back. */
  boxFryScale: number
  crumbs: Puff[]
}

const EAT_CYCLE = 3.2
const GRABBED = 3 // the outer right fry, the one his right hand can reach
const SHOULDER_R: Point = { x: 48.4, y: 40 }
const MOUTH: Point = { x: 31.96, y: 43 } // the face's mouth (32, 50) in body space
const HELD_W = 5.72 // 6.5 × 0.88
const HELD_L = 21.1 // 24 × 0.88, the grabbed fry's length
const BITE = 7 // body units eaten per bite (the third bite takes the rest)
const GRIP = 2 // the hand holds the fry this far from its back end
const GRAB: Point = { x: 43.7, y: 30.2 } // the hand on the fry, right where it sits in the box
const PULLED: Point = { x: 43.7, y: 21.2 } // ...and after pulling it up out of the box
const ANGLE_UP = -73 // the fry in the box points up and a little right (17°)
const ANGLE_FEED = -218 // pointing down-left into the mouth (= 142°, swung over the top)
const FEED_START = 0.85
const BITE_S = 0.55
const PUSH = 0.27 // part of a bite spent pushing the fry in with the mouth open; then chomp and chew
const REGROW_START = 2.85

const lerp = (a: number, b: number, p: number) => a + (b - a) * p
const lerpPt = (a: Point, b: Point, p: number): Point => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) })
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2)
const easeOutBack = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2

const FEED_DIR: Point = { x: Math.cos(rad(142)), y: Math.sin(rad(142)) } // from the hand towards the mouth

/** Where the hand must be so the fry's front end (length `len`) is at `end`. */
const handFor = (end: Point, len: number): Point => ({
  x: end.x - (len - GRIP) * FEED_DIR.x,
  y: end.y - (len - GRIP) * FEED_DIR.y,
})
const outsideMouth = (d: number): Point => ({ x: MOUTH.x - d * FEED_DIR.x, y: MOUTH.y - d * FEED_DIR.y })

/** A rubber-hose arm from the shoulder to `target`: stretches when the target is out of reach, elbow bent outwards. */
function reach(shoulder: Point, target: Point) {
  const dx = target.x - shoulder.x
  const dy = target.y - shoulder.y
  const d = Math.max(0.01, Math.hypot(dx, dy))
  const k = Math.max(1, (d / (UPPER_ARM + FOREARM)) * 1.12)
  const a = UPPER_ARM * k
  const b = FOREARM * k
  const bend = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))))
  const angle = Math.atan2(dy, dx) + bend // + = clockwise on screen: the right elbow points outwards
  const elbow = { x: shoulder.x + a * Math.cos(angle), y: shoulder.y + a * Math.sin(angle) }
  return { path: polyline(shoulder, elbow, target), hand: target }
}

/** Crumbs flying off the mouth `s` seconds after a chomp. */
function crumbsAt(s: number): Puff[] {
  if (s < 0 || s > 0.4) return []
  return [
    { vx: -26, vy: -14 },
    { vx: -16, vy: 4 },
    { vx: -8, vy: -20 },
    { vx: 6, vy: 10 },
  ].map((c) => ({
    x: n(MOUTH.x - 2 + c.vx * s),
    y: n(MOUTH.y + 1 + c.vy * s + 70 * s * s), // a little gravity
    r: 0.9,
    opacity: n(1 - s / 0.4),
  }))
}

/** The whole snack at time `t` (seconds since the hover started). */
function computeEating(t: number) {
  const c = t % EAT_CYCLE
  const pose = computePose(null)
  const rest = pose.arms[1].hand

  let hand = rest
  let held: EatScene['held'] = null
  let mouth: Mouth = 'smile'
  let chew = 0
  let crumbs: Puff[] = []
  let squash = 0
  let boxFryScale = c < 0.4 ? 1 : 0

  if (c < 0.4) {
    // Reach up to the fry in the box
    hand = lerpPt(rest, GRAB, easeInOut(c / 0.4))
  } else if (c < 0.6) {
    // Pull it up and out
    hand = lerpPt(GRAB, PULLED, easeInOut((c - 0.4) / 0.2))
    held = { ...hand, angle: ANGLE_UP, length: HELD_L, bitten: false }
  } else if (c < FEED_START) {
    // Swing it over the top, down into the mouth; the mouth opens on the way
    const p = easeInOut((c - 0.6) / (FEED_START - 0.6))
    hand = lerpPt(PULLED, handFor(outsideMouth(3), HELD_L), p)
    held = { ...hand, angle: lerp(ANGLE_UP, ANGLE_FEED, p), length: HELD_L, bitten: false }
    mouth = p > 0.55 ? 'open' : 'smile'
  } else if (c < FEED_START + 3 * BITE_S) {
    // Three bites: push in with the mouth open, chomp (crumbs, a squash), chew while pulling back a little
    const k = Math.floor((c - FEED_START) / BITE_S)
    const q = (c - FEED_START) / BITE_S - k
    const before = HELD_L - BITE * k
    if (q < PUSH) {
      const end = lerpPt(outsideMouth(3), outsideMouth(-0.5), easeInOut(q / PUSH))
      hand = handFor(end, before)
      held = { ...hand, angle: ANGLE_FEED, length: before, bitten: k > 0 }
      mouth = 'open'
    } else {
      const r = (q - PUSH) / (1 - PUSH)
      const sinceChomp = (q - PUSH) * BITE_S
      mouth = 'chew'
      chew = Math.sin(sinceChomp * 2 * Math.PI * 7)
      crumbs = crumbsAt(sinceChomp)
      squash = 0.05 * Math.sin(Math.PI * Math.min(1, sinceChomp / 0.15))
      if (k < 2) {
        const after = before - BITE
        hand = handFor(lerpPt(outsideMouth(-0.5), outsideMouth(3), easeInOut(r)), after)
        held = { ...hand, angle: ANGLE_FEED, length: after, bitten: true }
      } else {
        // The last bite takes it all: the empty hand goes back down
        hand = lerpPt(handFor(outsideMouth(-0.5), GRIP + 0.5), rest, easeInOut(r))
      }
    }
  } else if (c < REGROW_START) {
    mouth = 'happy' // mmm
  } else {
    // A fresh fry grows back in the box
    boxFryScale = n(Math.max(0, easeOutBack(clamp01((c - REGROW_START) / 0.3))))
  }

  pose.arms[1] = reach(SHOULDER_R, hand)
  const mascotTransform =
    `translate(${PIVOT.x} ${PIVOT.y}) scale(${n(1 + squash)} ${n(1 - squash)}) ` +
    `translate(${-PIVOT.x} ${-PIVOT.y})`

  return {
    pose,
    mascotTransform,
    mascotOpacity: 1,
    legBlur: false,
    hideBittenFry: false,
    dust: [] as Puff[],
    streaks: [] as { x1: number; x2: number; y: number; opacity: number }[],
    droppedFry: null as { transform: string; opacity: number } | null,
    smoke: [] as Puff[],
    eat: { mouth, chew: n(chew), held, boxFryScale, crumbs } as EatScene | null,
  }
}

/** The held fry, drawn along +x from the hand (body space); a bite notch at the front once bitten. */
function heldFryPath(length: number, bitten: boolean): string {
  const h = HELD_W / 2
  const back = -GRIP
  const front = length - GRIP
  const tip = bitten
    ? // two little tooth arcs bitten into the front end
      `L${n(front)} ${-h} A1.5 1.5 0 0 0 ${n(front - 1)} 0 A1.5 1.5 0 0 0 ${n(front)} ${h}`
    : `L${n(front - 1.5)} ${-h} Q${n(front)} ${-h} ${n(front)} 0 Q${n(front)} ${h} ${n(front - 1.5)} ${h}`
  return `M${n(back + 1.5)} ${-h} ${tip} L${n(back + 1.5)} ${h} Q${n(back)} ${h} ${n(back)} 0 Q${n(back)} ${-h} ${n(back + 1.5)} ${-h} Z`
}

/** Seconds since `active` became true, updated every frame; null while inactive. */
function useAnimationTime(active: boolean) { if ((globalThis as any).__T !== undefined) return active ? (globalThis as any).__T as number : null;
  const [time, setTime] = useState<number | null>(null)

  useEffect(() => {
    if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      setTime((now - start) / 1000)
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [active])

  return active ? time : null
}

/** The face while eating (face space, like the other faces): wide open, chewing, or happy with closed eyes. */
function EatingFace({ mouth, chew }: { mouth: Mouth; chew: number }) {
  const eyes =
    mouth === 'happy' ? (
      <path
        d="M23.8 44 Q26 40.8 28.2 44 M35.8 44 Q38 40.8 40.2 44"
        fill="none"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    ) : (
      <>
        <g fill={INK}>
          <ellipse cx="26" cy="43" rx="2.2" ry="2.8" />
          <ellipse cx="38" cy="43" rx="2.2" ry="2.8" />
        </g>
        <g fill="#fff">
          <circle cx="26.8" cy="42" r="0.9" />
          <circle cx="38.8" cy="42" r="0.9" />
        </g>
      </>
    )

  let mouthShape
  if (mouth === 'open') {
    mouthShape = (
      <>
        <ellipse cx="32" cy="50.6" rx="3.2" ry="3.6" fill={INK} />
        <ellipse cx="32" cy="52.6" rx="1.9" ry="1.1" fill="#FF7A8A" />
      </>
    )
  } else if (mouth === 'chew') {
    const w = n(0.7 * chew)
    mouthShape = (
      <path
        d={`M28.6 ${n(50 + w)} Q30.3 ${n(48.8 - w)} 32 50 Q33.7 ${n(51.2 + w)} 35.4 ${n(50 - w)}`}
        fill="none"
        stroke={INK}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    )
  } else if (mouth === 'happy') {
    mouthShape = <path d="M27.5 48.5 Q32 54.5 36.5 48.5" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
  } else {
    mouthShape = <path d="M28 49 Q32 53.5 36 49" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
  }

  return (
    <>
      {eyes}
      {mouthShape}
    </>
  )
}

/** BiteFetch mascot: a box of fries on little legs that zips off to deliver (one fry already bitten). */
export function Logo({ size = 40, running = false, eating = false }: LogoProps) {
  // Strip characters (e.g. ":" or "«»") that can break url(#id) references.
  const id = `logo${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const biteMask = `${id}-bite`
  const boxGradient = `${id}-box`

  const time = useAnimationTime(running || eating)
  const scene =
    time === null
      ? {
          pose: computePose(null),
          mascotTransform: undefined as string | undefined,
          mascotOpacity: 1,
          legBlur: false,
          hideBittenFry: false,
          dust: [] as Puff[],
          streaks: [] as { x1: number; x2: number; y: number; opacity: number }[],
          droppedFry: null as { transform: string; opacity: number } | null,
          smoke: [] as Puff[],
          eat: null as EatScene | null,
        }
      : eating
        ? computeEating(time)
        : computeGetaway(time)
  const { pose, eat } = scene

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      overflow="visible"
      role="img"
      aria-label="BiteFetch logo"
    >
      <defs>
        <mask id={biteMask}>
          <rect width="64" height="64" fill="white" />
          <circle cx="35.8" cy="5" r="4.2" fill="black" />
          <circle cx="31.2" cy="2.2" r="3" fill="black" />
        </mask>
        <linearGradient id={boxGradient} x1="0" x2="1">
          <stop offset="0" stopColor="#F0444F" />
          <stop offset="0.7" stopColor="#E02F3C" />
          <stop offset="1" stopColor="#B81E2C" />
        </linearGradient>
      </defs>

      {/* speed lines — the "fetch" (only while standing: the getaway draws its own) */}
      {time === null && (
        <g stroke="#FFB238" strokeWidth="2.4" strokeLinecap="round">
          <line x1="1" y1="20" x2="7" y2="20" />
          <line x1="3" y1="27" x2="8" y2="27" />
          <line x1="1" y1="34" x2="6" y2="34" />
        </g>
      )}

      {/* dust kicked up by the spinning feet */}
      {scene.dust.map((puff, i) => (
        <circle
          key={i}
          cx={puff.x}
          cy={puff.y}
          r={puff.r}
          opacity={puff.opacity}
          fill="#E9DCC4"
          stroke={INK}
          strokeWidth="0.6"
        />
      ))}

      {/* streaks left behind by the zip */}
      {scene.streaks.map((line, i) => (
        <line
          key={i}
          x1={line.x1}
          x2={line.x2}
          y1={line.y}
          y2={line.y}
          opacity={line.opacity}
          stroke="#FFB238"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ))}

      {scene.mascotOpacity > 0 && (
        <g transform={scene.mascotTransform} opacity={scene.mascotOpacity}>
          {/* legs, drawn first so the hips tuck under the box */}
          {pose.legs.map((leg, i) => (
            <g key={i} opacity={scene.legBlur ? 0.55 : 1}>
              {/* spinning-in-place blur: a dashed "wheel" where the leg is */}
              {scene.legBlur && (
                <ellipse
                  cx={n(leg.hip.x)}
                  cy={n(leg.hip.y + 5.5)}
                  rx="6.5"
                  ry="5.5"
                  fill="none"
                  stroke={INK}
                  strokeWidth="1.6"
                  strokeDasharray="3 2.4"
                  strokeDashoffset={n(-(time ?? 0) * 90 - i * 3)}
                />
              )}
              <path
                d={leg.path}
                fill="none"
                stroke={INK}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* sneaker, toes pointing right (the running direction) */}
              <path
                d="M-2 0.4 Q-2 -1.8 0.6 -1.6 L2.6 -0.9 Q5 -0.4 5 1 Q5 1.9 3.8 1.9 L-1 1.9 Q-2 1.9 -2 0.4 Z"
                transform={`translate(${n(leg.foot.x)} ${n(leg.foot.y)}) rotate(${n(leg.shoeAngle)})`}
                fill="#fff"
                stroke={INK}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </g>
          ))}

          <g transform={pose.bodyTransform}>
            {/* fries, box and face are drawn in the original 64×64 space, scaled to leave room for legs */}
            <g transform="translate(3.8 -1) scale(0.88)">
              <g fill="#FFCB45" stroke="#E79A12" strokeWidth="1.2" strokeLinejoin="round">
                {pose.fries.map((fry, i) => {
                  if (fry.bitten && scene.hideBittenFry) return null
                  // eating: the fry in his hand is not in the box; it grows back up from the box at the end
                  const grow = eat && i === GRABBED ? eat.boxFryScale : 1
                  if (grow <= 0) return null
                  return (
                    <rect
                      key={i}
                      x={fry.x}
                      y={fry.y}
                      width="6.5"
                      height={fry.height}
                      rx="2"
                      transform={
                        grow === 1
                          ? fry.transform
                          : `${fry.transform} translate(${fry.pivotX} 34) scale(1 ${grow}) translate(${-fry.pivotX} -34)`
                      }
                      mask={fry.bitten ? `url(#${biteMask})` : undefined}
                    />
                  )
                })}
              </g>

              <path
                d="M10 28 Q15.5 34.5 21 28 Q26.5 34.5 32 28 Q37.5 34.5 43 28 Q48.5 34.5 54 28 L48.5 58.5 Q32 62 15.5 58.5 Z"
                fill={`url(#${boxGradient})`}
                stroke="#9E1623"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />

              <g fill="#FF9BAA" opacity="0.8">
                <ellipse cx="21.5" cy="48.5" rx="2.6" ry="1.6" />
                <ellipse cx="42.5" cy="48.5" rx="2.6" ry="1.6" />
              </g>

              {eat ? (
                <EatingFace mouth={eat.mouth} chew={eat.chew} />
              ) : pose.running ? (
                /* struggling face: furrowed brows, squeezed eyes, gritted teeth */
                <g
                  transform={`translate(${pose.faceShake} 0)`}
                  stroke={INK}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22.5 37.5 L28 39.5 M41.5 37.5 L36 39.5" fill="none" strokeWidth="1.8" />
                  <path d="M23.5 41 L27.5 43.3 L23.5 45.6" fill="none" strokeWidth="2" />
                  <path d="M40.5 41 L36.5 43.3 L40.5 45.6" fill="none" strokeWidth="2" />
                  <path
                    d="M26.5 48 Q32 46.6 37.5 48 L37 51.6 Q32 53.4 27 51.6 Z"
                    fill="#fff"
                    strokeWidth="1.4"
                  />
                  <path d="M26.8 49.8 Q32 49.2 37.2 49.8 M30 47.4 V52.6 M34 47.4 V52.6" fill="none" strokeWidth="0.8" />
                </g>
              ) : (
                <>
                  <g fill={INK}>
                    <ellipse cx="26" cy="43" rx="2.2" ry="2.8" />
                    <ellipse cx="38" cy="43" rx="2.2" ry="2.8" />
                  </g>
                  <g fill="#fff">
                    <circle cx="26.8" cy="42" r="0.9" />
                    <circle cx="38.8" cy="42" r="0.9" />
                  </g>
                  <path
                    d="M28 49 Q32 53.5 36 49"
                    fill="none"
                    stroke={INK}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </>
              )}

              {pose.sweat.map((drop, i) => (
                <path
                  key={i}
                  d="M0 -2.6 Q2 0 1.6 1.2 A1.7 1.7 0 0 1 -1.6 1.2 Q-2 0 0 -2.6 Z"
                  transform={`translate(${drop.x} ${drop.y}) rotate(${drop.angle})`}
                  opacity={drop.opacity}
                  fill="#7CCBFF"
                  stroke="#2B8BD1"
                  strokeWidth="0.6"
                />
              ))}
            </g>

            {/* eating: the fry in his hand (in front of the face, under the hand) and the crumbs of each chomp */}
            {eat?.held && (
              <path
                d={heldFryPath(eat.held.length, eat.held.bitten)}
                transform={`translate(${n(eat.held.x)} ${n(eat.held.y)}) rotate(${n(eat.held.angle)})`}
                fill="#FFCB45"
                stroke="#E79A12"
                strokeWidth="1.05"
                strokeLinejoin="round"
              />
            )}
            {eat?.crumbs.map((crumb, i) => (
              <circle
                key={i}
                cx={crumb.x}
                cy={crumb.y}
                r={crumb.r}
                opacity={crumb.opacity}
                fill="#FFCB45"
                stroke="#E79A12"
                strokeWidth="0.5"
              />
            ))}

            {/* arms with cartoon-glove hands */}
            {pose.arms.map((arm, i) => (
              <g key={i}>
                <path
                  d={arm.path}
                  fill="none"
                  stroke={INK}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx={n(arm.hand.x)} cy={n(arm.hand.y)} r="2" fill="#fff" stroke={INK} strokeWidth="1.2" />
              </g>
            ))}
          </g>
        </g>
      )}

      {/* the bitten fry, left behind in mid-air: same space as the fries in the box */}
      {scene.droppedFry && (
        <g transform="translate(3.8 -1) scale(0.88)" opacity={scene.droppedFry.opacity}>
          <rect
            x={BITTEN.x}
            y={BITTEN.y}
            width="6.5"
            height={BITTEN.height}
            rx="2"
            transform={scene.droppedFry.transform}
            mask={`url(#${biteMask})`}
            fill="#FFCB45"
            stroke="#E79A12"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </g>
      )}

      {/* the smoke cloud where the mascot stood */}
      {scene.smoke.map((puff, i) => (
        <circle
          key={i}
          cx={puff.x}
          cy={puff.y}
          r={puff.r}
          opacity={puff.opacity}
          fill="#FFF8EC"
          stroke={INK}
          strokeWidth="1"
        />
      ))}
    </svg>
  )
}
