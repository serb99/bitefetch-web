import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import {
    acceptOffer, declineOffer, getCourierState, getCurrentCourierOrder, getCurrentOffer, markDelivered, pickUp,
    reportProblem, sendPosition, setOnline,
    type CourierOffer, type CourierOrder, type CourierState, type DeclineReason, type ProblemCategory,
} from '../api/courier';
import { RoleGate } from '../components/RoleGate';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';

// /courier: the courier's app in the browser. The simulator and the robots use the same API.
// - The position goes to the API every 3 s while sharing is on: from the device (GPS) or, for testing on a
//   desktop, a test position that can jump to the restaurant or the customer (pickup and delivery check 150 m).
// - Offers and order changes arrive over the socket (offer.created / offer.closed / order.updated in the courier's
//   user room); a slow poll backs them up.

const SEND_EVERY_MS = 3000;
const SAFETY_POLL_MS = 15_000;
type LatLng = { lat: number; lng: number };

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

    if (!state) return <main>{error ? <p role="alert">{error}</p> : <p>Loading...</p>}</main>;

    const secondsLeft = offer ? Math.max(0, Math.round((offer.deadline - now) / 1000)) : 0;
    const online = state.availability === 'online';

    return (
        <main>
            <h1>Courier</h1>
            {error && <p role="alert">{error}</p>}

            <section>
                <h2>Location</h2>
                <label><input type="radio" checked={mode === 'off'} onChange={() => setMode('off')} /> Not sharing</label>{' '}
                <label><input type="radio" checked={mode === 'gps'} onChange={() => setMode('gps')} /> My device (GPS)</label>{' '}
                <label><input type="radio" checked={mode === 'test'} onChange={() => setMode('test')} /> Test position</label>
                {mode === 'gps' && !gpsSupported && <p role="alert">This browser cannot share the location here. Use a test position.</p>}
                {mode === 'gps' && gpsNote && <p role="alert">{gpsNote}</p>}
                {mode === 'test' && (
                    <div>
                        <label>Lat <input type="number" step="0.0001" value={testPos.lat} onChange={(e) => setTestPos({ ...testPos, lat: Number(e.target.value) })} /></label>{' '}
                        <label>Lng <input type="number" step="0.0001" value={testPos.lng} onChange={(e) => setTestPos({ ...testPos, lng: Number(e.target.value) })} /></label>{' '}
                        {order && <button type="button" onClick={() => setTestPos({ lat: order.restaurant.lat, lng: order.restaurant.lng })}>Go to the restaurant</button>}{' '}
                        {order && <button type="button" onClick={() => setTestPos({ lat: order.customer.lat, lng: order.customer.lng })}>Go to the customer</button>}
                        {!order && offer && <button type="button" onClick={() => setTestPos({ lat: offer.offer.restaurant.lat, lng: offer.offer.restaurant.lng })}>Go near the offer's restaurant</button>}
                    </div>
                )}
                <p><small>Last position received: {state.positionReceivedAt ? new Date(state.positionReceivedAt).toLocaleTimeString('ro-RO') : 'never'}{state.positionFresh ? ' (fresh)' : ' (too old)'}</small></p>
            </section>

            <section>
                <h2>{online ? 'Online' : 'Offline'}</h2>
                {state.offlineReason && !online && state.offlineReason !== 'manual' && (
                    <p>You were set offline: {state.offlineReason === 'missed_offers' ? 'two offers in a row were not answered' : state.offlineReason === 'no_position' ? 'no position for 2 minutes' : 'your account was suspended'}.</p>
                )}
                <button type="button" disabled={busy} onClick={() => void run(() => setOnline(!online))}>{online ? 'Go offline' : 'Go online'}</button>
            </section>

            {offer && !order && (
                <section aria-live="polite">
                    <h2>New offer · {secondsLeft} s left</h2>
                    <p><strong>{offer.offer.restaurant.name}</strong>, {offer.offer.restaurant.address}</p>
                    <p>
                        {offer.offer.distanceToRestaurantM !== null && <>{(offer.offer.distanceToRestaurantM / 1000).toFixed(1)} km to the restaurant · </>}
                        {(offer.offer.deliveryDistanceM / 1000).toFixed(1)} km delivery · {offer.offer.itemCount} items
                    </p>
                    <button type="button" disabled={busy || secondsLeft === 0} onClick={() => void run(() => acceptOffer(offer.offer.id))}>Accept</button>{' '}
                    <DeclineButtons disabled={busy || secondsLeft === 0} onDecline={(reason) => void run(() => declineOffer(offer.offer.id, reason))} />
                </section>
            )}

            {order && (
                <section>
                    <h2>Order {order.orderCode} · {order.status === 'picked_up' ? 'on the way to the customer' : 'go to the restaurant'}</h2>
                    <p>Pick up at <strong>{order.restaurant.name}</strong>, {order.restaurant.address}{order.restaurant.phone && ` · ${order.restaurant.phone}`}</p>
                    <p>Deliver to <strong>{order.customer.firstName}</strong>, {order.customer.street}{order.customer.details && `, ${order.customer.details}`}, {order.customer.city}</p>
                    <ul>{order.items.map((i) => <li key={i.name}>{i.quantity} × {i.name}</li>)}</ul>
                    <p>
                        {order.status === 'picked_up' ? (
                            <a href={routeLink(order.restaurant, order.customer)} target="_blank" rel="noreferrer">Open the route to the customer</a>
                        ) : (
                            <a href={pointLink(order.restaurant)} target="_blank" rel="noreferrer">Show the restaurant on the map</a>
                        )}
                    </p>
                    {order.status !== 'picked_up' ? (
                        <button type="button" disabled={busy} onClick={() => void run(() => pickUp(order.id))}>I picked it up</button>
                    ) : (
                        <button type="button" disabled={busy} onClick={() => void run(() => markDelivered(order.id))}>Delivered</button>
                    )}
                    <ProblemForm disabled={busy} onReport={(category, note) => void run(() => reportProblem(order.id, category, note))} />
                </section>
            )}

            {online && !offer && !order && <p>Waiting for an offer...</p>}
        </main>
    );
}

function DeclineButtons({ disabled, onDecline }: { disabled: boolean; onDecline: (r?: DeclineReason) => void }) {
    const [reason, setReason] = useState<DeclineReason | ''>('');
    return (
        <span>
            <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value as DeclineReason | '')} disabled={disabled}>
                <option value="">No reason</option>
                <option value="too_far">Too far</option>
                <option value="busy">Busy</option>
                <option value="vehicle_unsuitable">Vehicle not suitable</option>
                <option value="other">Other</option>
            </select>{' '}
            <button type="button" disabled={disabled} onClick={() => onDecline(reason || undefined)}>Decline</button>
        </span>
    );
}

function ProblemForm({ disabled, onReport }: { disabled: boolean; onReport: (c: ProblemCategory, note?: string) => void }) {
    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState<ProblemCategory>('customer_unreachable');
    const [note, setNote] = useState('');
    if (!open) return <p><button type="button" onClick={() => setOpen(true)}>Report a problem</button></p>;
    return (
        <form onSubmit={(e) => { e.preventDefault(); onReport(category, note.trim() || undefined); setOpen(false); setNote(''); }}>
            <select aria-label="Problem" value={category} onChange={(e) => setCategory(e.target.value as ProblemCategory)}>
                <option value="customer_unreachable">The customer does not answer</option>
                <option value="wrong_or_missing_items">Wrong or missing items</option>
                <option value="vehicle_issue">Problem with my vehicle</option>
                <option value="restaurant_closed">The restaurant is closed</option>
                <option value="other">Something else</option>
            </select>{' '}
            <input aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} required={category === 'other'} placeholder="What happened?" />{' '}
            <button type="submit" disabled={disabled}>Send to support</button>{' '}
            <button type="button" onClick={() => setOpen(false)}>Cancel</button>
        </form>
    );
}

export default function CourierPage() {
    return <RoleGate role="courier"><Courier /></RoleGate>;
}
