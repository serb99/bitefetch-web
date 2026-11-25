import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './DeliveredCelebration.css';

// A fry dips into ketchup and gets bitten twice, crumbs flying, then "Order completed!" pops in.
// Played once, only when the order page sees the order change to delivered (animate = true): full screen,
// then it fades away and onFinished sends the customer home. Otherwise only the "Order completed!" card.

const INK = '#3A1A12';
const FRY = '#FFCB45';
const FRY_EDGE = '#E79A12';
const KETCHUP = '#D62828';

const DURATION_S = 2.6;
const DIPPED_AT = 0.8;           // the tip is in the ketchup from here on
const BITES = [1.6, 1.95];       // seconds; each one takes a chunk out and throws crumbs
const CRUMB_LIFE_S = 0.9;

// The fry's path: [time, x, y, rotation]. Rotation 0 = tip pointing down (into the cup).
const FRY_KEYS: [number, number, number, number][] = [
    [0, 22, 18, -40],    // swoops in from the top left
    [0.6, 60, 50, 0],    // above the cup
    [0.85, 60, 72, 0],   // dipped
    [1.1, 60, 46, 0],    // pulled out
    [1.45, 62, 60, 160], // flipped, ketchup tip up, ready to be eaten
    [DURATION_S, 62, 60, 160],
];

// Bite marks in the fry's own space (the tip is at y = 30)
const BITE_MARKS = [
    { cx: 4, cy: 29, r: 6.5 },
    { cx: -3.5, cy: 21, r: 6.5 },
];

// Crumbs per bite: start velocity (px/s), size, colour. Fixed, so the animation is the same every time.
const CRUMBS = [
    { vx: -38, vy: -55, size: 3.2, ketchup: false },
    { vx: -15, vy: -80, size: 2.4, ketchup: true },
    { vx: 12, vy: -65, size: 3, ketchup: false },
    { vx: 34, vy: -45, size: 2.2, ketchup: false },
    { vx: -26, vy: -30, size: 2, ketchup: true },
    { vx: 24, vy: -90, size: 2.6, ketchup: false },
];
const GRAVITY = 260;

const n = (v: number) => Number(v.toFixed(2));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

function fryAt(t: number): { x: number; y: number; a: number } {
    for (let i = 1; i < FRY_KEYS.length; i++) {
        const [t1, x1, y1, a1] = FRY_KEYS[i];
        if (t <= t1) {
            const [t0, x0, y0, a0] = FRY_KEYS[i - 1];
            const p = easeInOut(clamp01((t - t0) / (t1 - t0)));
            return { x: x0 + (x1 - x0) * p, y: y0 + (y1 - y0) * p, a: a0 + (a1 - a0) * p };
        }
    }
    const [, x, y, a] = FRY_KEYS[FRY_KEYS.length - 1];
    return { x, y, a };
}

// A point of the fry's own space in the picture's space (same maths as SVG translate + rotate).
function toWorld(fry: { x: number; y: number; a: number }, px: number, py: number) {
    const r = (fry.a * Math.PI) / 180;
    return { x: fry.x + px * Math.cos(r) - py * Math.sin(r), y: fry.y + px * Math.sin(r) + py * Math.cos(r) };
}

/** Seconds since mount, every frame, stopping at `duration`; null when not animating. */
function usePlayOnce(active: boolean, duration: number): number | null {
    const [time, setTime] = useState<number | null>(null);

    useEffect(() => {
        if (!active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const start = performance.now();
        let frame = requestAnimationFrame(function tick(now) {
            const t = (now - start) / 1000;
            setTime(Math.min(t, duration));
            if (t < duration) frame = requestAnimationFrame(tick);
        });
        return () => cancelAnimationFrame(frame);
    }, [active, duration]);

    return active ? time : null;
}

function FryScene({ t }: { t: number }) {
    const id = `fry${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const fry = fryAt(t);

    // A small jolt on each bite
    const jolt = BITES.reduce((sum, at) => {
        const s = t - at;
        return s >= 0 && s < 0.15 ? sum + 2.5 * Math.sin((s / 0.15) * Math.PI) : sum;
    }, 0);

    // A ketchup drop falling back into the cup after the dip
    const dripS = (t - 1.05) / 0.35;
    const drip = dripS >= 0 && dripS <= 1 ? { x: 60, y: 76 + 24 * dripS * dripS, opacity: 1 - dripS * 0.6 } : null;

    // Ripples in the ketchup when the fry goes in
    const splashS = (t - 0.75) / 0.4;

    const crumbs = BITES.flatMap((at, b) => {
        const s = t - at;
        if (s < 0 || s > CRUMB_LIFE_S) return [];
        const from = toWorld(fry, BITE_MARKS[b].cx, BITE_MARKS[b].cy);
        return CRUMBS.map((crumb, i) => ({
            key: `${b}-${i}`,
            x: n(from.x + crumb.vx * s),
            y: n(from.y + crumb.vy * s + 0.5 * GRAVITY * s * s),
            rot: n((crumb.vx > 0 ? 1 : -1) * 540 * s),
            size: crumb.size,
            ketchup: crumb.ketchup,
            opacity: n(1 - clamp01((s - CRUMB_LIFE_S * 0.6) / (CRUMB_LIFE_S * 0.4))),
        }));
    });

    return (
        <svg className="fry-scene" viewBox="0 0 120 120" aria-hidden="true">
            <defs>
                <mask id={`${id}-bites`} maskUnits="userSpaceOnUse" x="-20" y="-40" width="40" height="80">
                    <rect x="-20" y="-40" width="40" height="80" fill="white" />
                    {BITE_MARKS.map((mark, i) =>
                        t >= BITES[i] ? <circle key={i} cx={mark.cx} cy={mark.cy} r={mark.r} fill="black" /> : null
                    )}
                </mask>
                <clipPath id={`${id}-shape`}>
                    <rect x="-5" y="-30" width="10" height="60" rx="3" />
                </clipPath>
            </defs>

            {/* the cup's back: rim and the ketchup surface */}
            <ellipse cx="60" cy="96" rx="26" ry="7" fill="#fffaf0" stroke={INK} strokeWidth="2" />
            <ellipse cx="60" cy="97" rx="21" ry="4.5" fill={KETCHUP} />
            {splashS >= 0 && splashS <= 1 && (
                <ellipse
                    cx="60"
                    cy="97"
                    rx={n(6 + 14 * splashS)}
                    ry={n(1.5 + 3 * splashS)}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="1"
                    opacity={n(1 - splashS)}
                />
            )}

            {/* the fry, with its ketchup tip and the bite marks */}
            <g transform={`translate(${n(fry.x + jolt)} ${n(fry.y)}) rotate(${n(fry.a)})`}>
                <g mask={`url(#${id}-bites)`}>
                    <rect x="-5" y="-30" width="10" height="60" rx="3" fill={FRY} stroke={FRY_EDGE} strokeWidth="1.4" />
                    {t >= DIPPED_AT && (
                        <g clipPath={`url(#${id}-shape)`}>
                            <path d="M-6 14 Q-3 18 0 15 Q3 12 6 16 L6 31 L-6 31 Z" fill={KETCHUP} />
                        </g>
                    )}
                    <rect x="-5" y="-30" width="10" height="60" rx="3" fill="none" stroke={INK} strokeWidth="1.6" />
                </g>
            </g>

            {/* the cup's front, drawn over the fry so the dipped tip looks inside */}
            <path
                d="M34 97 Q60 107 86 97 L82 112 Q60 119 38 112 Z"
                fill="#fffaf0"
                stroke={INK}
                strokeWidth="2"
                strokeLinejoin="round"
            />
            <path d="M42 103 Q60 108 78 103" fill="none" stroke={KETCHUP} strokeWidth="2.5" strokeLinecap="round" />

            {drip && <circle cx={drip.x} cy={n(drip.y)} r="2.2" fill={KETCHUP} opacity={n(drip.opacity)} />}

            {crumbs.map((c) => (
                <rect
                    key={c.key}
                    x={n(-c.size / 2)}
                    y={n(-c.size / 2)}
                    width={c.size}
                    height={c.size}
                    rx={c.ketchup ? c.size / 2 : 0.6}
                    transform={`translate(${c.x} ${c.y}) rotate(${c.rot})`}
                    fill={c.ketchup ? KETCHUP : FRY}
                    stroke={c.ketchup ? 'none' : FRY_EDGE}
                    strokeWidth="0.6"
                    opacity={c.opacity}
                />
            ))}
        </svg>
    );
}

// Full-screen timeline: scene 0-2.6 s (message pops at 2.3), hold, fade out, then onFinished.
// FADE_START_S and FADE_S must match the delivered-overlay-out animation in the CSS.
const FADE_START_S = 4.2;
const FADE_S = 0.6;

function Message() {
    return (
        <div className="delivered-message">
            <p className="delivered-title">Order completed!</p>
            <p className="delivered-text">Your food has arrived. Enjoy your meal!</p>
        </div>
    );
}

// Over the whole page (portal into body, so the sticky header and the page's layout cannot clip it).
// A click or Escape skips the wait. The timer is cleared on unmount: leaving the page never redirects later.
function DeliveredOverlay({ onFinished }: { onFinished: () => void }) {
    const t = usePlayOnce(true, DURATION_S);
    const finished = useRef(false);
    const finish = useCallback(() => {
        if (finished.current) return;   // the timer and a click can both fire
        finished.current = true;
        onFinished();
    }, [onFinished]);

    useEffect(() => {
        const timer = window.setTimeout(finish, (FADE_START_S + FADE_S) * 1000);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') finish();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('keydown', onKey);
        };
    }, [finish]);

    return createPortal(
        <div className="delivered-overlay" role="status" onClick={finish}>
            <section className={`delivered delivered--big${t !== null ? ' delivered--animated' : ''}`}>
                {t !== null && <FryScene t={t} />}
                <Message />
                <p className="delivered-skip">Click anywhere to continue</p>
            </section>
        </div>,
        document.body,
    );
}

interface DeliveredCelebrationProps {
    animate: boolean;           // true only when the page saw the order become delivered just now
    onFinished?: () => void;    // after the full-screen celebration faded out (the page redirects)
}

export function DeliveredCelebration({ animate, onFinished }: DeliveredCelebrationProps) {
    // Opened on an order that was already delivered: just the card, no overlay, no redirect
    if (!animate || !onFinished) {
        return (
            <section className="delivered" role="status">
                <Message />
            </section>
        );
    }
    return <DeliveredOverlay onFinished={onFinished} />;
}
