import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api/http';
import {
    acceptOffer, declineOffer, getCourierState, getCurrentCourierOrder, getCurrentOffer, markDelivered, pickUp,
    reportProblem, sendPosition, setOnline,
    type CourierOffer, type CourierOrder, type CourierState, type DeclineReason, type ProblemCategory,
} from '../api/courier';
import { RoleBadge } from '../components/RoleBadge';
import { RoleGate } from '../components/RoleGate';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';
import './CourierPage.css';

// /courier: the courier's app in the browser. The simulator and the robots use the same API.
// - The position goes to the API every 3 s while sharing is on: from the device (GPS) or, for testing on a
//   desktop, a test position that can jump to the restaurant or the customer (pickup and delivery check 150 m).
// - Offers and order changes arrive over the socket (offer.created / offer.closed / order.updated in the courier's
//   user room); a slow poll backs them up.
// Styled in CourierPage.css (prefix cour-; courier- is taken by CourierMap.css).

const SEND_EVERY_MS = 3000;
const SAFETY_POLL_MS = 15_000;
const OFFER_URGENT_S = 10;
type LatLng = { lat: number; lng: number };

const VEHICLE: Record<string, { icon: string; label: string }> = {
    bike: { icon: '🚲', label: 'Bike' },
    scooter: { icon: '🛵', label: 'Scooter' },
    car: { icon: '🚗', label: 'Car' },
    robot: { icon: '🤖', label: 'Robot' },
    robot_car: { icon: '🚙', label: 'Robot car' },
};

const SHARE_MODES: { value: 'off' | 'gps' | 'test'; icon: string; label: string }[] = [
    { value: 'off', icon: '🚫', label: 'Not sharing' },
    { value: 'gps', icon: '📡', label: 'My device (GPS)' },
    { value: 'test', icon: '🧪', label: 'Test position' },
];

function courierError(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'POSITION_STALE': return 'Your position is too old. Turn on location sharing and wait a few seconds.';
            case 'TOO_FAR_AWAY': {
                const d = err.details as { distanceM?: number; maxDistanceM?: number } | null;
                return `You are ${d?.distanceM ?? '?'} m away; you have to be within ${d?.maxDistanceM ?? 150} m.`;
            }
            case 'OFFER_CLOSED': return 'This offer is no longer available.';
            case 'ORDER_STATUS_CHANGED': return 'This order changed (it may have been reassigned or cancelled).';
            case 'ACCOUNT_NOT_ACTIVE': return 'Your account is not active.';
            case 'NO_COURIER_PROFILE': return 'Your courier account is not approved yet.';
        }
        return err.message;
    }
    return 'Could not reach the server, try again.';
}

function pointLink(p: LatLng): string {
    return `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;
}

function routeLink(from: LatLng, to: LatLng): string {
    return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${from.lat},${from.lng};${to.lat},${to.lng}`;
}

function km(m: number): string {
    return `${(m / 1000).toFixed(1)} km`;
}

// Every state of the page sits on the same canvas
function frame(children: ReactNode) {
    return (
        <main className="cour-page cartoon-page">
            <div className="cour-wrap">{children}</div>
        </main>
    );
}

function Courier() {
    const connected = useRealtimeConnected();
    const [state, setState] = useState<CourierState | null>(null);
    const [offer, setOffer] = useState<{ offer: CourierOffer; deadline: number } | null>(null);
    const [order, setOrder] = useState<CourierOrder | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(() => Date.now());

    // Position sharing
    const [mode, setMode] = useState<'off' | 'gps' | 'test'>('off');
    const [testPos, setTestPos] = useState<LatLng>({ lat: 46.7712, lng: 23.6236 });
    const latest = useRef<{ lat: number; lng: number; accuracyM?: number | null; headingDeg?: number | null; speedMps?: number | null } | null>(null);
    const [gpsNote, setGpsNote] = useState<string | null>(null);

    const loadState = useCallback(() => { getCourierState().then(setState).catch((err) => setError(courierError(err))); }, []);
    const loadOffer = useCallback(() => {
        getCurrentOffer()
            .then(({ offer: o }) => setOffer(o ? { offer: o, deadline: Date.now() + o.secondsLeft * 1000 } : null))
            .catch(() => {});
    }, []);
    const loadOrder = useCallback(() => { getCurrentCourierOrder().then(({ order: o }) => setOrder(o)).catch(() => {}); }, []);
    const loadAll = useCallback(() => { loadState(); loadOffer(); loadOrder(); }, [loadState, loadOffer, loadOrder]);

    useEffect(() => {
        loadAll();
        const id = window.setInterval(loadAll, SAFETY_POLL_MS);
        return () => window.clearInterval(id);
    }, [loadAll, connected]);
    useSocketEvent('offer.created', () => loadOffer());
    useSocketEvent('offer.closed', () => { loadOffer(); loadOrder(); });
    useSocketEvent('order.updated', () => loadOrder());

    // The countdown moves every second without asking the server
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(id);
    }, []);

    // GPS: watchPosition keeps `latest` up to date while the mode is gps
    const gpsSupported = 'geolocation' in navigator && window.isSecureContext;
    useEffect(() => {
        if (mode !== 'gps' || !gpsSupported) return;
        const id = navigator.geolocation.watchPosition(
            (p) => {
                setGpsNote(null);
                latest.current = {
                    lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy,
                    headingDeg: p.coords.heading ?? null, speedMps: p.coords.speed ?? null,
                };
            },
            (err) => setGpsNote(err.code === err.PERMISSION_DENIED ? 'Location access is off for this site.' : 'No GPS position yet.'),
            { enableHighAccuracy: true, maximumAge: 2000, timeout: 15_000 },
        );
        return () => navigator.geolocation.clearWatch(id);
    }, [mode, gpsSupported]);
    useEffect(() => {
        if (mode === 'test') latest.current = { ...testPos };
    }, [mode, testPos]);
    // Send the latest position every 3 s
    useEffect(() => {
        if (mode === 'off') return;
        const id = window.setInterval(() => {
            if (latest.current) sendPosition(latest.current).catch(() => {});
        }, SEND_EVERY_MS);
        if (latest.current) sendPosition(latest.current).then(loadState).catch(() => {});
        return () => window.clearInterval(id);
    }, [mode, loadState]);

    async function run(action: () => Promise<unknown>) {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(courierError(err));
        } finally {
            setBusy(false);
            loadAll();
        }
    }

    if (!state) {
        return frame(
            <div className="cour-card cour-small">
                {error ? (
                    <p className="cour-problem" role="alert">{error}</p>
                ) : (
                    <>
                        <span className="cour-dots" aria-hidden="true"><span /><span /><span /></span>
                        <p role="status">Loading...</p>
                    </>
                )}
            </div>,
        );
    }

    const secondsLeft = offer ? Math.max(0, Math.round((offer.deadline - now) / 1000)) : 0;
    const online = state.availability === 'online';
    const vehicle = VEHICLE[state.vehicleType] ?? { icon: '🛵', label: state.vehicleType };

    return frame(
        <>
            <header className="cour-head">
                <div>
                    <h1>Courier</h1>
                    <p className="cour-subtitle">Grab an offer, bring the bite.</p>
                    <p className={`cour-live${connected ? ' is-live' : ''}`}>
                        <span className="cour-live-dot" aria-hidden="true" />
                        {connected ? 'Live' : 'Reconnecting, checking every 15 s'}
                    </p>
                </div>
                <RoleBadge />
            </header>

            {error && (
                <p className="cour-problem cour-problem--sticky" role="alert">
                    {error}
                    <button type="button" className="cour-problem-ok" onClick={() => setError(null)}>OK</button>
                </p>
            )}

            <div className="cour-layout">
                {/* ---- Online / offline ---- */}
                <section className={`cour-card cour-status${online ? ' is-online' : ''}`} aria-label="Availability">
                    <div className="cour-status-top">
                        <span className="cour-status-light" aria-hidden="true" />
                        <div>
                            <h2>{online ? 'You are online' : 'You are offline'}</h2>
                            <p className="cour-muted">{online ? 'Offers can come any moment.' : 'Go online to get offers.'}</p>
                        </div>
                        <span className="cour-chip" title="Your vehicle">
                            <span aria-hidden="true">{vehicle.icon}</span> {vehicle.label}
                        </span>
                    </div>
                    {state.offlineReason && !online && state.offlineReason !== 'manual' && (
                        <p className="cour-note">
                            You were set offline: {state.offlineReason === 'missed_offers' ? 'two offers in a row were not answered' : state.offlineReason === 'no_position' ? 'no position for 2 minutes' : 'your account was suspended'}.
                        </p>
                    )}
                    <button
                        type="button"
                        className={`cour-btn ${online ? 'cour-btn--off' : 'cour-btn--go'} cour-btn--wide`}
                        disabled={busy}
                        onClick={() => void run(() => setOnline(!online))}
                    >
                        {online ? 'Go offline' : 'Go online'}
                    </button>
                </section>

                {/* ---- The work: an offer, the current order, or waiting ---- */}
                <div className="cour-work">
                    {offer && !order && (
                        <section className="cour-card cour-offer" aria-live="polite" aria-label="New offer">
                            <div className="cour-band cour-band--offer">
                                <h2>🔔 New offer</h2>
                                <span
                                    className={`cour-timer${secondsLeft <= OFFER_URGENT_S ? ' is-urgent' : ''}`}
                                    role="timer"
                                >
                                    ⏱ {secondsLeft} s left
                                </span>
                            </div>
                            <div className="cour-body">
                                <p className="cour-place">
                                    <strong>{offer.offer.restaurant.name}</strong>
                                    {offer.offer.restaurant.address && <span>📍 {offer.offer.restaurant.address}</span>}
                                </p>
                                <ul className="cour-stats">
                                    {offer.offer.distanceToRestaurantM !== null && (
                                        <li><strong>{km(offer.offer.distanceToRestaurantM)}</strong> to the restaurant</li>
                                    )}
                                    <li><strong>{km(offer.offer.deliveryDistanceM)}</strong> delivery</li>
                                    <li><strong>{offer.offer.itemCount}</strong> {offer.offer.itemCount === 1 ? 'item' : 'items'}</li>
                                </ul>
                                <div className="cour-actions">
                                    <button
                                        type="button"
                                        className="cour-btn cour-btn--go"
                                        disabled={busy || secondsLeft === 0}
                                        onClick={() => void run(() => acceptOffer(offer.offer.id))}
                                    >
                                        ✓ Accept
                                    </button>
                                    <DeclineButtons disabled={busy || secondsLeft === 0} onDecline={(reason) => void run(() => declineOffer(offer.offer.id, reason))} />
                                </div>
                            </div>
                        </section>
                    )}

                    {order && (
                        <section className="cour-card cour-order" aria-label={`Order ${order.orderCode}`}>
                            <div className={`cour-band ${order.status === 'picked_up' ? 'cour-band--deliver' : 'cour-band--pickup'}`}>
                                <h2>{order.status === 'picked_up' ? '🛵 On the way to the customer' : '🍳 Go to the restaurant'}</h2>
                                <span className="cour-code">{order.orderCode}</span>
                            </div>
                            <div className="cour-body">
                                <ol className="cour-legs">
                                    <li className={order.status === 'picked_up' ? 'is-done' : 'is-now'}>
                                        <span className="cour-leg-dot" aria-hidden="true">{order.status === 'picked_up' ? '✓' : '1'}</span>
                                        <div>
                                            <span className="cour-leg-label">Pick up at</span>
                                            <strong>{order.restaurant.name}</strong>
                                            <span className="cour-muted">
                                                {order.restaurant.address}{order.restaurant.phone && ` · ${order.restaurant.phone}`}
                                            </span>
                                        </div>
                                    </li>
                                    <li className={order.status === 'picked_up' ? 'is-now' : ''}>
                                        <span className="cour-leg-dot" aria-hidden="true">2</span>
                                        <div>
                                            <span className="cour-leg-label">Deliver to</span>
                                            <strong>{order.customer.firstName}</strong>
                                            <span className="cour-muted">
                                                {order.customer.street}{order.customer.details && `, ${order.customer.details}`}, {order.customer.city}
                                            </span>
                                        </div>
                                    </li>
                                </ol>

                                <ul className="cour-items">
                                    {order.items.map((i) => (
                                        <li key={i.name}><span className="cour-qty">{i.quantity}×</span> {i.name}</li>
                                    ))}
                                </ul>

                                <div className="cour-actions">
                                    {order.status !== 'picked_up' ? (
                                        <button type="button" className="cour-btn cour-btn--go" disabled={busy} onClick={() => void run(() => pickUp(order.id))}>
                                            🛍️ I picked it up
                                        </button>
                                    ) : (
                                        <button type="button" className="cour-btn cour-btn--go" disabled={busy} onClick={() => void run(() => markDelivered(order.id))}>
                                            🏠 Delivered
                                        </button>
                                    )}
                                    {order.status === 'picked_up' ? (
                                        <a className="cour-btn cour-btn--plain" href={routeLink(order.restaurant, order.customer)} target="_blank" rel="noreferrer">
                                            🗺️ Route to the customer
                                        </a>
                                    ) : (
                                        <a className="cour-btn cour-btn--plain" href={pointLink(order.restaurant)} target="_blank" rel="noreferrer">
                                            🗺️ Restaurant on the map
                                        </a>
                                    )}
                                </div>
                                <ProblemForm disabled={busy} onReport={(category, note) => void run(() => reportProblem(order.id, category, note))} />
                            </div>
                        </section>
                    )}

                    {!offer && !order && (
                        <div className="cour-card cour-idle">
                            <span className="cour-idle-icon" aria-hidden="true">{online ? vehicle.icon : '😴'}</span>
                            {online ? (
                                <>
                                    <p className="cour-idle-title">Waiting for an offer...</p>
                                    <span className="cour-dots" aria-hidden="true"><span /><span /><span /></span>
                                </>
                            ) : (
                                <>
                                    <p className="cour-idle-title">Taking a break</p>
                                    <p className="cour-muted">Share your location and go online to get offers.</p>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* ---- Location sharing ---- */}
                <section className="cour-card cour-location" aria-label="Location">
                    <h2>📍 Location</h2>
                    <fieldset className="cour-modes">
                        <legend className="cour-visually-hidden">Share my location from</legend>
                        {SHARE_MODES.map((m) => (
                            <label key={m.value} className="cour-mode">
                                <input type="radio" name="cour-share" checked={mode === m.value} onChange={() => setMode(m.value)} />
                                <span aria-hidden="true">{m.icon}</span> {m.label}
                            </label>
                        ))}
                    </fieldset>
                    {mode === 'gps' && !gpsSupported && <p className="cour-problem" role="alert">This browser cannot share the location here. Use a test position.</p>}
                    {mode === 'gps' && gpsNote && <p className="cour-problem" role="alert">{gpsNote}</p>}
                    {mode === 'test' && (
                        <div className="cour-test">
                            <div className="cour-coords">
                                <label className="cour-field">
                                    Lat
                                    <input type="number" step="0.0001" value={testPos.lat} onChange={(e) => setTestPos({ ...testPos, lat: Number(e.target.value) })} />
                                </label>
                                <label className="cour-field">
                                    Lng
                                    <input type="number" step="0.0001" value={testPos.lng} onChange={(e) => setTestPos({ ...testPos, lng: Number(e.target.value) })} />
                                </label>
                            </div>
                            <div className="cour-jumps">
                                {order && <button type="button" className="cour-btn cour-btn--small" onClick={() => setTestPos({ lat: order.restaurant.lat, lng: order.restaurant.lng })}>🍳 Go to the restaurant</button>}
                                {order && <button type="button" className="cour-btn cour-btn--small" onClick={() => setTestPos({ lat: order.customer.lat, lng: order.customer.lng })}>🏠 Go to the customer</button>}
                                {!order && offer && <button type="button" className="cour-btn cour-btn--small" onClick={() => setTestPos({ lat: offer.offer.restaurant.lat, lng: offer.offer.restaurant.lng })}>🍳 Go near the offer's restaurant</button>}
                            </div>
                        </div>
                    )}
                    <p className="cour-last">
                        Last position: {state.positionReceivedAt ? new Date(state.positionReceivedAt).toLocaleTimeString('ro-RO') : 'never'}
                        <span className={`cour-fresh${state.positionFresh ? ' is-fresh' : ''}`}>{state.positionFresh ? 'fresh' : 'too old'}</span>
                    </p>
                </section>
            </div>
        </>,
    );
}

function DeclineButtons({ disabled, onDecline }: { disabled: boolean; onDecline: (r?: DeclineReason) => void }) {
    const [reason, setReason] = useState<DeclineReason | ''>('');
    return (
        <span className="cour-decline">
            <select className="cour-select" aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value as DeclineReason | '')} disabled={disabled}>
                <option value="">No reason</option>
                <option value="too_far">Too far</option>
                <option value="busy">Busy</option>
                <option value="vehicle_unsuitable">Vehicle not suitable</option>
                <option value="other">Other</option>
            </select>
            <button type="button" className="cour-btn cour-btn--off" disabled={disabled} onClick={() => onDecline(reason || undefined)}>Decline</button>
        </span>
    );
}

function ProblemForm({ disabled, onReport }: { disabled: boolean; onReport: (c: ProblemCategory, note?: string) => void }) {
    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState<ProblemCategory>('customer_unreachable');
    const [note, setNote] = useState('');
    if (!open) {
        return (
            <button type="button" className="cour-quiet" onClick={() => setOpen(true)}>⚠️ Report a problem</button>
        );
    }
    return (
        <form
            className="cour-problem-form"
            onSubmit={(e) => { e.preventDefault(); onReport(category, note.trim() || undefined); setOpen(false); setNote(''); }}
        >
            <h3>⚠️ What went wrong?</h3>
            <select className="cour-select" aria-label="Problem" value={category} onChange={(e) => setCategory(e.target.value as ProblemCategory)}>
                <option value="customer_unreachable">The customer does not answer</option>
                <option value="wrong_or_missing_items">Wrong or missing items</option>
                <option value="vehicle_issue">Problem with my vehicle</option>
                <option value="restaurant_closed">The restaurant is closed</option>
                <option value="other">Something else</option>
            </select>
            <input
                className="cour-input"
                aria-label="Note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                required={category === 'other'}
                placeholder={category === 'other' ? 'What happened? (required)' : 'What happened? (optional)'}
            />
            <div className="cour-actions">
                <button type="submit" className="cour-btn cour-btn--red" disabled={disabled}>Send to support</button>
                <button type="button" className="cour-btn cour-btn--plain" onClick={() => setOpen(false)}>Cancel</button>
            </div>
        </form>
    );
}

export default function CourierPage() {
    return <RoleGate role="courier"><Courier /></RoleGate>;
}
