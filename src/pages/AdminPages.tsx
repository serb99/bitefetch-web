import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router-dom';
import { MapContainer, Marker, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import '../components/CourierMap.css';
import { ApiError } from '../api/http';
import * as admin from '../api/admin';
import { RoleGate } from '../components/RoleGate';
import { courierIcon } from '../components/CourierMap';
import { formatPrice } from '../utils/formatPrice';
import './AdminPages.css';

// The admin screens. One layout with a menu; each page lists, filters and acts.
// Every action sends the version the page loaded: VERSION_CONFLICT means someone else acted first, so the page
// reloads and shows the new state.

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' }) : '');

function errorText(err: unknown): string {
    if (err instanceof ApiError) {
        if (err.code === 'VERSION_CONFLICT') return 'Someone changed this in the meantime. The list was reloaded: check and try again.';
        if (err.code === 'SESSION_ENDED') return 'Your session ended. Log in again.';
        return `${err.message}${err.code ? ` (${err.code})` : ''}`;
    }
    return 'Could not reach the server, try again.';
}

// Load a list, reload it after every action, show errors in one place. `key` says when to load again
// (the filter as a string); the newest `load` is always the one called.
function useAdminList<T>(load: () => Promise<T>, key: string) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const loadRef = useRef(load);
    useEffect(() => {
        loadRef.current = load;
    });
    const reload = useCallback(() => loadRef.current().then(setData).catch((err) => setError(errorText(err))), []);
    useEffect(() => { void reload(); }, [reload, key]);
    const act = useCallback(async (action: () => Promise<unknown>) => {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
            void reload();
        }
    }, [reload]);
    return { data, error, busy, act, reload };
}

// A reason box that appears next to an action button (reasons are 3 to 500 characters)
// danger: the closed button shows red text (reject, suspend, delete)
function ReasonAction({ label, disabled, onConfirm, danger = false }: { label: string; disabled: boolean; onConfirm: (reason: string) => void; danger?: boolean }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    if (!open) {
        return <button type="button" className={`adm-btn${danger ? ' adm-btn--danger' : ''}`} disabled={disabled} onClick={() => setOpen(true)}>{label}</button>;
    }
    const ok = reason.trim().length >= 3;
    return (
        <span className="adm-reason">
            <input
                className="adm-input"
                aria-label={`${label}: reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason (at least 3 characters)"
                maxLength={500}
                autoFocus
            />
            <button
                type="button"
                className="adm-btn adm-btn--red"
                disabled={disabled || !ok}
                onClick={() => { onConfirm(reason.trim()); setOpen(false); setReason(''); }}
            >
                {label}
            </button>
            <button type="button" className="adm-btn" onClick={() => setOpen(false)}>Cancel</button>
        </span>
    );
}

function Problem({ error }: { error: string | null }) {
    return error ? <p className="adm-problem" role="alert">{error}</p> : null;
}

// Admins read the database values as they are ("ready_for_pickup"), only with spaces. The colour says how it is going.
const human = (value: string) => value.replace(/_/g, ' ');

type Tone = 'good' | 'info' | 'warn' | 'bad' | 'muted';
const TONE: Record<string, Tone> = {
    // users, applications
    active: 'good', approved: 'good', suspended: 'bad', deleted: 'muted', rejected: 'bad',
    pending_approval: 'warn', pending_activation: 'warn', pending: 'warn',
    // orders
    pending_payment: 'warn', placed: 'info', accepted: 'info', ready_for_pickup: 'info', picked_up: 'info',
    delivered: 'good', cancelled: 'muted', expired: 'muted',
    // payment (pending is above)
    authorized: 'info', captured: 'good', voided: 'muted', capture_failed: 'bad',
    // dispatch
    not_started: 'muted', searching: 'warn', assigned: 'good', no_courier: 'bad',
    // incidents, chats, couriers
    open: 'warn', resolved: 'good', closed: 'muted', superseded: 'muted', online: 'good', offline: 'muted',
};

function Pill({ value, label }: { value: string; label?: string }) {
    return <span className={`adm-pill adm-pill--${TONE[value] ?? 'muted'}`}>{label ?? human(value)}</span>;
}

const ORDER_STATUSES = ['pending_payment', 'placed', 'accepted', 'ready_for_pickup', 'picked_up', 'delivered', 'cancelled', 'rejected', 'expired'];

// ---------------------------------------------------------------- layout

export function AdminLayout() {
    return <RoleGate role="admin"><AdminShell /></RoleGate>;
}

function AdminShell() {
    const links: [string, string][] = [
        ['applications', 'Applications'], ['users', 'Users'], ['orders', 'Orders'], ['incidents', 'Incidents'],
        ['cancel-requests', 'Cancel requests'], ['fleet', 'Fleet map'], ['settings', 'Settings'],
    ];
    return (
        <main className="adm-page cartoon-page">
            <div className="adm-wrap">
                <h1 className="adm-title">Admin</h1>
                {/* NavLink marks the open page with aria-current="page" (styled as the pressed tab) */}
                <nav aria-label="Admin" className="adm-nav">
                    {links.map(([to, label]) => <NavLink key={to} to={`/admin/${to}`} className="adm-tab">{label}</NavLink>)}
                    <Link to="/chats" className="adm-tab">💬 Support chats</Link>
                </nav>
                <Outlet />
            </div>
        </main>
    );
}

// ---------------------------------------------------------------- applications

const APPLICATION_TABS: { status: admin.Application['status']; label: string }[] = [
    { status: 'pending', label: '⏳ Waiting' },
    { status: 'approved', label: '✓ Approved' },
    { status: 'rejected', label: '✕ Rejected' },
];

const MAX_ATTEMPTS = 3;   // the API's application limit (accountLifecycleService)

const VEHICLE: Record<string, string> = { bike: '🚲 Bike', scooter: '🛵 Scooter', car: '🚗 Car' };

export function AdminApplications() {
    const [status, setStatus] = useState<admin.Application['status']>('pending');
    const { data, error, busy, act } = useAdminList(() => admin.listApplications(status), status);
    return (
        <section className="apps" aria-labelledby="apps-title">
            <div className="adm-head">
                <h2 id="apps-title">Applications {data && <span className="adm-count">{data.length}</span>}</h2>
                <div className="adm-segment" role="group" aria-label="Show">
                    {APPLICATION_TABS.map((t) => (
                        <button
                            key={t.status}
                            type="button"
                            aria-pressed={status === t.status}
                            onClick={() => setStatus(t.status)}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
            </div>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data?.length === 0 && (
                <p className="adm-empty">
                    <span aria-hidden="true">{status === 'pending' ? '🎉' : '🗂️'}</span>
                    {status === 'pending' ? 'No one is waiting. All caught up!' : 'Nothing here.'}
                </p>
            )}
            <ul className="apps-list">
                {data?.map((a) => {
                    const owner = a.role === 'restaurant_owner';
                    return (
                        <li key={a.id} className={`apps-card apps-card--${a.status}`}>
                            <div className="apps-top">
                                <span className="apps-icon" aria-hidden="true">{owner ? '🍳' : '🛵'}</span>
                                <div className="apps-who">
                                    <span className="apps-name">{a.user.fullName}</span>
                                    <span className="apps-contact">
                                        {a.user.email}{a.user.phone && <> · {a.user.phone}</>}
                                    </span>
                                </div>
                                <span className={`apps-role apps-role--${owner ? 'owner' : 'courier'}`}>
                                    {owner ? 'Restaurant owner' : 'Courier'}
                                </span>
                            </div>

                            {owner && a.restaurant && (
                                <div className={`apps-restaurant${a.restaurant.ownerId ? ' is-claimed' : ''}`}>
                                    <span aria-hidden="true">🏪</span>
                                    <div>
                                        <strong>{a.restaurant.name}</strong>
                                        {a.restaurant.address && <span className="apps-address">{a.restaurant.address}</span>}
                                    </div>
                                    {a.restaurant.ownerId && <span className="apps-warning">⚠️ Already has an owner</span>}
                                </div>
                            )}
                            {!owner && (
                                <p className="apps-vehicle">
                                    Vehicle: <strong>{a.details.vehicleType ? VEHICLE[a.details.vehicleType] ?? a.details.vehicleType : '?'}</strong>
                                </p>
                            )}

                            <p className="apps-meta">
                                Applied {when(a.createdAt)}
                                <span className={`apps-attempt${a.attemptNo >= MAX_ATTEMPTS ? ' is-last' : ''}`}>
                                    attempt {a.attemptNo} of {MAX_ATTEMPTS}
                                </span>
                                <span className="apps-account">account: {a.user.status.replace(/_/g, ' ')}</span>
                            </p>

                            {a.status === 'pending' ? (
                                <div className="apps-actions">
                                    <button
                                        type="button"
                                        className="adm-btn adm-btn--go"
                                        disabled={busy}
                                        onClick={() => void act(() => admin.approveApplication(a.id, a.version))}
                                    >
                                        ✓ Approve
                                    </button>
                                    <ReasonAction label="Reject" danger disabled={busy} onConfirm={(r) => void act(() => admin.rejectApplication(a.id, a.version, r))} />
                                </div>
                            ) : (
                                <p className={`apps-decided apps-decided--${a.status}`}>
                                    {a.status === 'approved' ? '✓ Approved' : '✕ Rejected'} {when(a.decidedAt)}
                                    {a.rejectReason && <span className="apps-reason">“{a.rejectReason}”</span>}
                                </p>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

// ---------------------------------------------------------------- users

export function AdminUsers() {
    const [filter, setFilter] = useState({ q: '', role: '', status: '' });
    const [applied, setApplied] = useState(filter);
    const { data, error, busy, act } = useAdminList(
        () => admin.listUsers({ q: applied.q || undefined, role: applied.role || undefined, status: applied.status || undefined }),
        JSON.stringify(applied),
    );
    return (
        <section aria-labelledby="adm-users-title">
            <div className="adm-head">
                <h2 id="adm-users-title">Users {data && <span className="adm-count">{data.length}</span>}</h2>
            </div>
            <form className="adm-filters" onSubmit={(e) => { e.preventDefault(); setApplied(filter); }}>
                <input className="adm-input adm-filters-grow" aria-label="Search" placeholder="🔍 Email or name" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
                <select className="adm-select" aria-label="Role" value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value })}>
                    <option value="">Any role</option><option value="customer">Customer</option><option value="restaurant_owner">Owner</option>
                    <option value="courier">Courier</option><option value="admin">Admin</option>
                </select>
                <select className="adm-select" aria-label="Status" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}>
                    <option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option>
                    <option value="pending_approval">Waiting for approval</option><option value="pending_activation">Not activated</option>
                    <option value="rejected">Rejected</option><option value="deleted">Deleted</option>
                </select>
                <button type="submit" className="adm-btn adm-btn--red">Search</button>
            </form>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data?.length === 0 && <p className="adm-empty"><span aria-hidden="true">🔍</span>Nobody matches these filters.</p>}
            {data && data.length > 0 && (
                <div className="adm-table-card">
                    <table className="adm-table">
                        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th><span className="adm-sr">Actions</span></th></tr></thead>
                        <tbody>
                            {data.map((u) => (
                                <tr key={u.id} className={u.status === 'deleted' ? 'is-faded' : undefined}>
                                    <td>
                                        <strong>{u.fullName}</strong>
                                        {u.courier && (
                                            <span className="adm-sub">
                                                {u.courier.isRobot ? '🤖' : VEHICLE[u.courier.vehicleType] ?? u.courier.vehicleType} · <Pill value={u.courier.availability} />
                                            </span>
                                        )}
                                        {u.restaurants.length > 0 && <span className="adm-sub">🏪 {u.restaurants.map((r) => r.name).join(', ')}</span>}
                                    </td>
                                    <td className="adm-wrap-any">{u.email}</td>
                                    <td><span className={`adm-role adm-role--${u.role}`}>{human(u.role)}</span></td>
                                    <td>
                                        <Pill value={u.status} />
                                        {u.statusReason && <span className="adm-sub">“{u.statusReason}”</span>}
                                    </td>
                                    <td>
                                        <div className="adm-row-actions">
                                            {u.role !== 'admin' && u.status === 'active' && <ReasonAction label="Suspend" danger disabled={busy} onConfirm={(r) => void act(() => admin.suspendUser(u.id, u.version, r))} />}
                                            {u.status === 'suspended' && <button type="button" className="adm-btn adm-btn--go" disabled={busy} onClick={() => void act(() => admin.reactivateUser(u.id, u.version))}>Reactivate</button>}
                                            {u.role !== 'admin' && u.status !== 'deleted' && <ReasonAction label="Delete" danger disabled={busy} onConfirm={(r) => void act(() => admin.deleteUser(u.id, u.version, r))} />}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

// ---------------------------------------------------------------- orders

export function AdminOrders() {
    const [status, setStatus] = useState('');
    const [code, setCode] = useState('');
    const [applied, setApplied] = useState({ status: '', code: '' });
    const { data, error } = useAdminList(() => admin.listAdminOrders({ status: applied.status || undefined, code: applied.code || undefined }), JSON.stringify(applied));
    return (
        <section aria-labelledby="adm-orders-title">
            <div className="adm-head">
                <h2 id="adm-orders-title">Orders {data && <span className="adm-count">{data.length}</span>}</h2>
            </div>
            <form className="adm-filters" onSubmit={(e) => { e.preventDefault(); setApplied({ status, code }); }}>
                <input className="adm-input adm-filters-grow" aria-label="Order code" placeholder="🔍 BF-..." value={code} onChange={(e) => setCode(e.target.value)} />
                <select className="adm-select" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Any status</option>
                    {ORDER_STATUSES.map((s) => <option key={s} value={s}>{human(s)}</option>)}
                </select>
                <button type="submit" className="adm-btn adm-btn--red">Search</button>
            </form>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data?.length === 0 && <p className="adm-empty"><span aria-hidden="true">🧾</span>No orders match these filters.</p>}
            {data && data.length > 0 && (
                <div className="adm-table-card">
                    <table className="adm-table">
                        <thead><tr><th>Order</th><th>Restaurant</th><th>Status</th><th>Payment</th><th>Dispatch</th><th className="adm-num">Total</th><th>Incidents</th></tr></thead>
                        <tbody>
                            {data.map((o) => (
                                <tr key={o.id}>
                                    <td>
                                        <Link to={`/admin/orders/${o.id}`} className="adm-code">{o.orderCode}</Link>
                                        <span className="adm-sub">{when(o.createdAt)}</span>
                                    </td>
                                    <td>{o.restaurant.name}</td>
                                    <td><Pill value={o.status} /></td>
                                    <td><Pill value={o.paymentStatus} /></td>
                                    <td><Pill value={o.dispatchState} /></td>
                                    <td className="adm-num adm-money">{formatPrice(o.totalMinor, o.currency)}</td>
                                    <td>{o.openIncidents > 0 && <span className="adm-alarm">⚠️ {o.openIncidents} open</span>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

export function AdminOrderDetail() {
    const { id } = useParams();
    const { data: o, error, busy, act } = useAdminList(() => admin.getAdminOrder(id!), id ?? '');
    if (!o) {
        return (
            <section>
                <Link to="/admin/orders" className="adm-back">← All orders</Link>
                <Problem error={error} />
                {!error && <p className="adm-message">Loading...</p>}
            </section>
        );
    }
    const active = !['delivered', 'cancelled', 'rejected', 'expired'].includes(o.status);
    const run = (action: admin.OrderAction, reason?: string) => void act(() => admin.orderAction(o.id, action, o.version, reason));
    const timeline: [string, string | null][] = [
        ['Created', o.createdAt], ['Placed', o.placedAt], ['Picked up', o.pickedUpAt], ['Delivered', o.deliveredAt], ['Ended', o.endedAt],
    ];
    const hasActions = active || o.dispatchState === 'no_courier' || o.paymentStatus === 'capture_failed';
    return (
        <section aria-labelledby="adm-order-title">
            <Link to="/admin/orders" className="adm-back">← All orders</Link>
            <Problem error={error} />

            <div className="adm-card adm-order-head">
                <div className="adm-order-title">
                    <h2 id="adm-order-title">Order {o.orderCode}</h2>
                    <Pill value={o.status} />
                </div>
                <p className="adm-order-from">
                    🏪 {o.restaurant.name} · <span className="adm-money">{formatPrice(o.totalMinor, o.currency)}</span>
                </p>
                <dl className="adm-facts">
                    <div><dt>Payment</dt><dd><Pill value={o.paymentStatus} /></dd></div>
                    <div><dt>Dispatch</dt><dd><Pill value={o.dispatchState} /> <span className="adm-sub-inline">round {o.dispatchRound}</span></dd></div>
                    <div><dt>Courier</dt><dd>{o.courierId ? `#${o.courierId}` : '—'}</dd></div>
                    <div><dt>Customer</dt><dd>#{o.customerId}</dd></div>
                </dl>
                <ol className="adm-timeline" aria-label="Times">
                    {timeline.filter(([, t]) => t).map(([label, t]) => (
                        <li key={label}><span>{label}</span> {when(t)}</li>
                    ))}
                </ol>
                {o.cancelReason && (
                    <p className="adm-ended">
                        Ended: <strong>{human(o.cancelReason)}</strong>{o.cancelNote && <> · “{o.cancelNote}”</>}
                    </p>
                )}
            </div>

            <div className="adm-detail-grid">
                <section className="adm-card" aria-labelledby="adm-actions-title">
                    <h3 id="adm-actions-title">Actions</h3>
                    {!hasActions && <p className="adm-muted">Nothing to do: the order has ended.</p>}
                    <div className="adm-action-list">
                        {active && <ReasonAction label="Cancel the order" danger disabled={busy} onConfirm={(r) => run('cancel', r)} />}
                        {active && o.courierId && o.status !== 'picked_up' && <ReasonAction label="Mark picked up" disabled={busy} onConfirm={(r) => run('mark-picked-up', r)} />}
                        {o.status === 'picked_up' && <ReasonAction label="Mark delivered" disabled={busy} onConfirm={(r) => run('mark-delivered', r)} />}
                        {o.dispatchState === 'no_courier' && <button type="button" className="adm-btn adm-btn--go" disabled={busy} onClick={() => run('retry-dispatch')}>🔁 Search couriers again</button>}
                        {o.courierId && ['accepted', 'ready_for_pickup'].includes(o.status) && <ReasonAction label="Take the order from this courier" disabled={busy} onConfirm={(r) => run('reassign-courier', r)} />}
                        {o.paymentStatus === 'capture_failed' && <button type="button" className="adm-btn adm-btn--go" disabled={busy} onClick={() => run('retry-capture')}>💳 Retry the payment capture</button>}
                    </div>
                </section>

                <section className="adm-card" aria-labelledby="adm-incidents-title">
                    <h3 id="adm-incidents-title">Incidents</h3>
                    {o.incidents.length === 0 ? <p className="adm-muted">None.</p> : (
                        <ul className="adm-items">{o.incidents.map((i) => (
                            <li key={i.id} className={`adm-item${i.resolvedAt ? ' is-done' : ''}`}>
                                <div className="adm-item-head">
                                    <strong>{human(i.type)}</strong>
                                    {i.category && <span className="adm-tag">{human(i.category)}</span>}
                                    <Pill value={i.resolvedAt ? 'resolved' : 'open'} />
                                </div>
                                <span className="adm-sub">Opened {when(i.openedAt)} by {i.openedBy}</span>
                                {i.details && <p className="adm-quote">{i.details}</p>}
                                {i.resolvedAt
                                    ? <span className="adm-sub">Resolved {when(i.resolvedAt)}{i.resolutionNote && `: ${i.resolutionNote}`}</span>
                                    : <div><ReasonAction label="Resolve" disabled={busy} onConfirm={(note) => void act(() => admin.resolveIncident(i.id, note))} /></div>}
                            </li>
                        ))}</ul>
                    )}
                </section>

                <section className="adm-card" aria-labelledby="adm-requests-title">
                    <h3 id="adm-requests-title">Cancel requests from the restaurant</h3>
                    {o.cancelRequests.length === 0 ? <p className="adm-muted">None.</p> : (
                        <ul className="adm-items">{o.cancelRequests.map((c) => (
                            <li key={c.id} className={`adm-item${c.status !== 'pending' ? ' is-done' : ''}`}>
                                <div className="adm-item-head">
                                    <strong>{human(c.reasonCode)}</strong>
                                    <Pill value={c.status} />
                                </div>
                                <span className="adm-sub">{when(c.createdAt)}</span>
                                {c.note && <p className="adm-quote">“{c.note}”</p>}
                                {c.status === 'pending' && (
                                    <div className="adm-row-actions">
                                        <button type="button" className="adm-btn adm-btn--red" disabled={busy} onClick={() => void act(() => admin.decideCancelRequest(c.id, 'approve', c.version))}>Approve (cancel the order)</button>
                                        <button type="button" className="adm-btn" disabled={busy} onClick={() => void act(() => admin.decideCancelRequest(c.id, 'reject', c.version))}>Reject</button>
                                    </div>
                                )}
                            </li>
                        ))}</ul>
                    )}
                </section>
            </div>

            <OrderChatReadOnly orderId={o.id} />
        </section>
    );
}

const CHAT_SENDER: Record<string, string> = { customer: 'Customer', restaurant_owner: 'Restaurant' };

// Chat: the admin reads the customer ↔ restaurant chat, never writes. Loaded only on a click (and again on
// "Reload"): every load is one row in the audit log.
function OrderChatReadOnly({ orderId }: { orderId: string }) {
    const [chat, setChat] = useState<admin.AdminOrderChat | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function load() {
        setBusy(true);
        setError(null);
        try {
            setChat(await admin.readOrderChat(orderId));
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="adm-card adm-chat" aria-labelledby="adm-chat-title">
            <div className="adm-chat-head">
                <div>
                    <h3 id="adm-chat-title">💬 Order chat <span className="adm-tag">read-only</span></h3>
                    <p className="adm-muted">🔍 Opening it is recorded in the audit log.</p>
                </div>
                <button type="button" className="adm-btn" disabled={busy} onClick={() => void load()}>
                    {busy ? 'Loading...' : chat ? 'Reload the chat' : 'Read the chat'}
                </button>
            </div>
            <Problem error={error} />
            {chat && !chat.conversation && <p className="adm-muted">The customer and the restaurant have not chatted about this order.</p>}
            {chat?.conversation && (
                <>
                    <p className="adm-sub">
                        <Pill value={chat.conversation.status} /> · {chat.conversation.lastSeq} messages{chat.truncated && ' (only the newest are shown)'}
                    </p>
                    {/* customer on the left, restaurant on the right, system lines in the middle */}
                    <ol className="adm-chat-list">{chat.messages.map((m) => (
                        m.kind === 'system' ? (
                            <li key={m.seq} className="adm-chat-system">{m.body} · {when(m.createdAt)}</li>
                        ) : (
                            <li key={m.seq} className={`adm-chat-msg adm-chat-msg--${m.senderRole === 'restaurant_owner' ? 'right' : 'left'}`}>
                                <div className="adm-chat-bubble">{m.body}</div>
                                <small>{CHAT_SENDER[m.senderRole ?? ''] ?? m.senderRole} · {when(m.createdAt)}</small>
                            </li>
                        )
                    ))}</ol>
                </>
            )}
        </section>
    );
}

// ---------------------------------------------------------------- incidents, cancel requests

export function AdminIncidents() {
    const [state, setState] = useState('open');
    const { data, error, busy, act } = useAdminList(() => admin.listIncidents(state), state);
    return (
        <section aria-labelledby="adm-incidents-list-title">
            <div className="adm-head">
                <h2 id="adm-incidents-list-title">Incidents {data && <span className="adm-count">{data.length}</span>}</h2>
                <div className="adm-segment" role="group" aria-label="Show">
                    {[['open', '⚠️ Open'], ['resolved', '✓ Resolved'], ['all', 'All']].map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={state === value} onClick={() => setState(value)}>{label}</button>
                    ))}
                </div>
            </div>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data?.length === 0 && (
                <p className="adm-empty">
                    <span aria-hidden="true">{state === 'open' ? '🌤️' : '🗂️'}</span>
                    {state === 'open' ? 'No open incidents. Smooth sailing!' : 'Nothing here.'}
                </p>
            )}
            <ul className="adm-grid-list">
                {data?.map((i) => (
                    <li key={i.id} className={`adm-card adm-item-card${i.resolvedAt ? ' is-done' : ' is-open'}`}>
                        <div className="adm-item-head">
                            <strong className="adm-item-title">{human(i.type)}</strong>
                            {i.category && <span className="adm-tag">{human(i.category)}</span>}
                            <Pill value={i.resolvedAt ? 'resolved' : 'open'} />
                        </div>
                        <span className="adm-sub">
                            {i.order
                                ? <Link to={`/admin/orders/${i.order.id}`} className="adm-code">{i.order.orderCode}</Link>
                                : <>🏪 {i.restaurant?.name}</>}
                            {' '}· opened {when(i.openedAt)} by {i.openedBy}
                        </span>
                        {i.details && <p className="adm-quote">{i.details}</p>}
                        {i.resolvedAt
                            ? <p className="adm-stamp adm-stamp--good">✓ Resolved {when(i.resolvedAt)}{i.resolutionNote && `: ${i.resolutionNote}`}</p>
                            : <div><ReasonAction label="Resolve" disabled={busy} onConfirm={(note) => void act(() => admin.resolveIncident(i.id, note))} /></div>}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function AdminCancelRequests() {
    const { data, error, busy, act } = useAdminList(() => admin.listCancelRequests(), '');
    return (
        <section aria-labelledby="adm-cancel-title">
            <div className="adm-head">
                <h2 id="adm-cancel-title">Cancel requests {data && <span className="adm-count">{data.length}</span>}</h2>
            </div>
            <p className="adm-intro">The food is ready but the restaurant wants to cancel (T14). Approving cancels the order.</p>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data?.length === 0 && <p className="adm-empty"><span aria-hidden="true">🎉</span>Nothing waiting.</p>}
            <ul className="adm-grid-list">
                {data?.map((c) => (
                    <li key={c.id} className="adm-card adm-item-card is-open">
                        <div className="adm-item-head">
                            <strong className="adm-item-title">🏪 {c.restaurant.name}</strong>
                            <Pill value={c.order.status} />
                        </div>
                        <span className="adm-sub">
                            asks to cancel <Link to={`/admin/orders/${c.order.id}`} className="adm-code">{c.order.orderCode}</Link> · {when(c.createdAt)}
                        </span>
                        <p className="adm-quote">
                            <strong>{human(c.reasonCode)}</strong>{c.note && <> · “{c.note}”</>}
                        </p>
                        <div className="adm-row-actions">
                            <button type="button" className="adm-btn adm-btn--red" disabled={busy} onClick={() => void act(() => admin.decideCancelRequest(c.id, 'approve', c.version))}>Approve (cancel)</button>
                            <button type="button" className="adm-btn" disabled={busy} onClick={() => void act(() => admin.decideCancelRequest(c.id, 'reject', c.version))}>Reject (keep the order)</button>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}

// ---------------------------------------------------------------- settings

function SettingRow({ s, busy, onSave }: { s: admin.Setting; busy: boolean; onSave: (v: number) => void }) {
    const [value, setValue] = useState(String(s.value));
    const changed = value !== String(s.value);
    return (
        <li className={`adm-setting${changed ? ' is-changed' : ''}`}>
            <div className="adm-setting-text">
                <code>{s.key}</code>
                {s.description && <span className="adm-sub">{s.description}</span>}
                <span className="adm-sub">Last change: {s.updatedBy ? `${s.updatedBy.fullName}, ` : ''}{when(s.updatedAt)}</span>
            </div>
            <div className="adm-setting-value">
                {s.editable ? (
                    <>
                        <input
                            className="adm-input adm-number"
                            type="number"
                            aria-label={s.key}
                            value={value}
                            min={s.min ?? undefined}
                            max={s.max ?? undefined}
                            step={1}
                            onChange={(e) => setValue(e.target.value)}
                        />
                        <span className="adm-range">{s.min} – {s.max}</span>
                    </>
                ) : (
                    <span className="adm-fixed" title="Not editable here">{String(s.value)} 🔒</span>
                )}
            </div>
            <div className="adm-setting-save">
                {s.editable && (
                    <button type="button" className="adm-btn adm-btn--red" disabled={busy || !changed} onClick={() => onSave(Number(value))}>Save</button>
                )}
            </div>
        </li>
    );
}

export function AdminSettings() {
    const { data, error, busy, act } = useAdminList(() => admin.listSettings(), '');
    return (
        <section aria-labelledby="adm-settings-title">
            <div className="adm-head">
                <h2 id="adm-settings-title">Platform settings</h2>
            </div>
            <p className="adm-intro">⚙️ Changes apply at once in the API and within 10 s in the worker. Every change is audited.</p>
            <Problem error={error} />
            {data === null && !error && <p className="adm-message">Loading...</p>}
            {data && (
                <ul className="adm-settings">
                    {data.map((s) => <SettingRow key={`${s.key}-${String(s.value)}`} s={s} busy={busy} onSave={(v) => void act(() => admin.updateSetting(s.key, v))} />)}
                </ul>
            )}
        </section>
    );
}

// ---------------------------------------------------------------- fleet map (idea #1)

const FLEET_POLL_MS = 5000;

export function AdminFleet() {
    const [couriers, setCouriers] = useState<admin.LiveCourier[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [hideRobots, setHideRobots] = useState(false);

    useEffect(() => {
        let cancelled = false;
        let timer: number | undefined;
        async function poll() {
            try {
                const list = await admin.listLiveCouriers();
                if (!cancelled) { setCouriers(list); setError(null); }
            } catch (err) {
                if (!cancelled) setError(errorText(err));
            }
            if (!cancelled) timer = window.setTimeout(poll, FLEET_POLL_MS);
        }
        void poll();
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, []);

    const shown = (couriers ?? []).filter((c) => !(hideRobots && c.isRobot));
    const placed = shown.filter((c) => c.position);
    const center: [number, number] = placed.length
        ? [placed.reduce((s, c) => s + c.position!.lat, 0) / placed.length, placed.reduce((s, c) => s + c.position!.lng, 0) / placed.length]
        : [46.7712, 23.6236];   // Cluj-Napoca

    return (
        <section aria-labelledby="adm-fleet-title">
            <div className="adm-head">
                <h2 id="adm-fleet-title">Fleet <span className="adm-count adm-count--live">● {shown.length} online</span></h2>
                <label className="adm-toggle">
                    <input type="checkbox" checked={hideRobots} onChange={(e) => setHideRobots(e.target.checked)} />
                    <span className="adm-toggle-box" aria-hidden="true">✓</span>
                    🤖 Hide robots
                </label>
            </div>
            <Problem error={error} />
            {couriers === null && !error && <p className="adm-message">Loading...</p>}
            {couriers && (
                <MapContainer className="courier-map adm-map" center={center} zoom={13}>
                    <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    {placed.map((c) => (
                        <Marker key={c.id} position={[c.position!.lat, c.position!.lng]} icon={courierIcon(c.vehicleType, c.position!.stale)}>
                            <Tooltip direction="top">{courierLine(c)}</Tooltip>
                        </Marker>
                    ))}
                </MapContainer>
            )}
            {couriers && shown.length === 0 && (
                <p className="adm-empty"><span aria-hidden="true">😴</span>No courier is online right now.</p>
            )}
            {shown.length > 0 && (
                <div className="adm-table-card">
                    <table className="adm-table">
                        <thead><tr><th>Courier</th><th>Doing</th><th>Position</th></tr></thead>
                        <tbody>
                            {shown.map((c) => (
                                <tr key={c.id}>
                                    <td>
                                        <strong>{c.isRobot ? `🤖 Robot ${c.firstName}` : c.firstName}</strong>
                                        <span className="adm-sub">{FLEET_VEHICLE[c.vehicleType] ?? c.vehicleType}</span>
                                    </td>
                                    <td>
                                        {c.activeOrder ? (
                                            <><span className="adm-code">{c.activeOrder.orderCode}</span> <Pill value={c.activeOrder.status} /></>
                                        ) : c.pendingOffer ? (
                                            <span className="adm-pill adm-pill--warn">offered {c.pendingOffer.orderCode} · {c.pendingOffer.secondsLeft} s left</span>
                                        ) : (
                                            <span className="adm-pill adm-pill--good">free</span>
                                        )}
                                    </td>
                                    <td>
                                        {c.position
                                            ? c.position.stale
                                                ? <span className="adm-pill adm-pill--bad">stale · {c.position.ageS} s old</span>
                                                : <span className="adm-fresh">● {c.position.ageS} s ago</span>
                                            : <span className="adm-pill adm-pill--muted">never sent</span>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

const FLEET_VEHICLE: Record<admin.LiveCourier['vehicleType'], string> = {
    bike: '🚲 bike', scooter: '🛵 scooter', car: '🚗 car', robot: '🤖 sidewalk robot', robot_car: '🚙 robot car',
};

function courierLine(c: admin.LiveCourier): ReactNode {
    const who = c.isRobot ? `Robot ${c.firstName}` : c.firstName;
    const doing = c.activeOrder ? `${c.activeOrder.orderCode} · ${c.activeOrder.status}` : c.pendingOffer ? `offer ${c.pendingOffer.orderCode} · ${c.pendingOffer.secondsLeft} s` : 'free';
    return <>{who}: {doing}{c.position?.stale && `, last seen ${c.position.ageS} s ago`}</>;
}
