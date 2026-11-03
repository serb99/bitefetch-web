import { useEffect, useId, useState } from 'react'

type LogoProps = {
  size?: number
  /** When true, the mascot sprints (struggling under its load of fries). */
  running?: boolean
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

const INK = '#3A1A12'

const rad = (deg: number) => (deg * Math.PI) / 180
const n = (value: number) => Number(value.toFixed(2))
/** Moves `length` from `from` in direction `angle` (degrees, 0 = straight down, + = right). */
const limb = (from: Point, angle: number, length: number): Point => ({
  x: from.x + length * Math.sin(rad(angle)),
  y: from.y + length * Math.cos(rad(angle)),
})
const polyline = (...points: Point[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${n(p.x)} ${n(p.y)}`).join(' ')

/** Every moving part of the mascot at a given time (null = standing still). */
function computePose(time: number | null) {
  const running = time !== null
  const t = time ?? 0
  const phase = running ? t * 2 * Math.PI * STRIDES_PER_SECOND : IDLE_PHASE

  // Body: bounces each footstep, leans forward, shakes from the effort, squashes on landing.
  const bob = running ? -1.6 * Math.abs(Math.sin(phase)) : 0
  const tilt = running
    ? 6 + 3 * Math.sin(2 * phase + 0.6) + 0.9 * Math.sin(t * 2 * Math.PI * 9)
    : 4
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
    return { path: polyline(hip, knee, foot), foot, shoeAngle: -shin * 0.7 }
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

/** Seconds since `active` became true, updated every frame; null while inactive. */
function useAnimationTime(active: boolean) {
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

/** BiteFetch mascot: a box of fries on little legs, sprinting to deliver (one fry already bitten). */
export function Logo({ size = 40, running = false }: LogoProps) {
  // Strip characters (e.g. ":" or "«»") that can break url(#id) references.
  const id = `logo${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const biteMask = `${id}-bite`
  const boxGradient = `${id}-box`

  const pose = computePose(useAnimationTime(running))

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

      {/* speed lines — the "fetch" */}
      <g stroke="#FFB238" strokeWidth="2.4" strokeLinecap="round">
        <line x1="1" y1="20" x2="7" y2="20" />
        <line x1="3" y1="27" x2="8" y2="27" />
        <line x1="1" y1="34" x2="6" y2="34" />
      </g>

      {/* legs, drawn first so the hips tuck under the box */}
      {pose.legs.map((leg, i) => (
        <g key={i}>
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
            {pose.fries.map((fry, i) => (
              <rect
                key={i}
                x={fry.x}
                y={fry.y}
                width="6.5"
                height={fry.height}
                rx="2"
                transform={fry.transform}
                mask={fry.bitten ? `url(#${biteMask})` : undefined}
              />
            ))}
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

          {pose.running ? (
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
    </svg>
  )
}
