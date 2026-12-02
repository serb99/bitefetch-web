import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import {
    getBoard, acceptOrder, rejectOrder, markReady, cancelOrder, requestCancellation,
    type BoardOrder, type BoardStatus,
} from '../api/ownerOrders';
import { useRealtimeConnected, useSocketEvent } from '../realtime/useRealtime';
import { OwnerOrderCard } from '../components/OwnerOrderCard';
import { RoleBadge } from '../components/RoleBadge';
import { STATUS_TEXT } from '../utils/orderStatus';
import './OwnerBoardPage.css';

// Connected: the owner's socket is in restaurant:{id}, so order.new / order.updated bring every change at once
// and the poll is only a safety net. Not connected: poll every 5 s, as before the sockets.
const LIVE_POLL_MS = 30_000;
const FALLBACK_POLL_MS = 5000;

const COLUMNS: { status: BoardStatus; title: string; icon: string; empty: string }[] = [
    { status: 'placed', title: 'New', icon: '🔔', empty: 'No new orders. The bell rings here.' },
    { status: 'accepted', title: 'Preparing', icon: '🍳', empty: 'Nothing on the stove.' },
    { status: 'ready_for_pickup', title: 'Ready', icon: '🛍️', empty: 'No bags waiting for a courier.' },
];

// What the owner reads when an action fails. The board reloads after every action anyway.
function actionMessage(err: unknown, orderCode: string): string {
    if (err instanceof ApiError) {
        if (err.code === 'ORDER_STATUS_CHANGED') {
            const status = (err.details as { status?: string } | null)?.status;
            const now = status && status in STATUS_TEXT ? STATUS_TEXT[status as keyof typeof STATUS_TEXT] : 'something else';
            return `${orderCode} changed in the meantime (now: ${now}).`;
        }
        if (err.code === 'ACCEPT_WINDOW_OVER') {
            return `Too late to accept ${orderCode}: the time to answer is over.`;
        }
        if (err.code === 'ORDER_NOT_FOUND') {
            return `${orderCode} is no longer on the board.`;
        }
        return `${orderCode}: ${err.message}`;
    }
    return `Could not reach the server for ${orderCode}, try again.`;
}

function Board() {
    const [orders, setOrders] = useState<BoardOrder[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());

    // The poll and the reload after an action can overlap: only the newest request may write the list.
    const latestRequest = useRef(0);
    const load = useCallback(async () => {
        const request = ++latestRequest.current;
        try {
            const board = await getBoard();
            if (request !== latestRequest.current) return;
            setOrders(board);
            setLoadError(null);
        } catch (err) {
            if (request !== latestRequest.current) return;
            setLoadError(err instanceof ApiError && err.code === 'NO_RESTAURANT'
                ? 'Your account has no restaurant yet.'
                : 'Could not load the board, retrying...');
        }
    }, []);

    // A paid order arrived, or one on the board changed (courier assigned, picked up, cancelled...): reload.
    // The events carry no board data on purpose; load() asks GET /owner/orders, which has the access rules.
    useSocketEvent('order.new', () => void load());
    useSocketEvent('order.updated', () => void load());

    // Poll: the next request starts only after the previous one finished, so they never pile up.
    // The effect runs again when the connection state changes, so a reconnect reloads at once
    // (for whatever changed while the socket was down).
    const connected = useRealtimeConnected();
    const pollMs = connected ? LIVE_POLL_MS : FALLBACK_POLL_MS;
    useEffect(() => {
        let cancelled = false;
        let timer: number | undefined;
        async function tick() {
            await load();
            if (!cancelled) timer = window.setTimeout(tick, pollMs);
        }
        void tick();
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [load, pollMs]);

    // The countdowns move every second without asking the server
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(id);
    }, []);

    // One action at a time per board: the buttons of the busy card are disabled while it runs.
    async function run(order: BoardOrder, action: () => Promise<unknown>): Promise<boolean> {
        setBusyId(order.id);
        setNotice(null);
        try {
            await action();
            return true;
        } catch (err) {
            setNotice(actionMessage(err, order.orderCode));
            return false;
        } finally {
            setBusyId(null);
            void load();
        }
    }

    const liveNote = (
        <p className={`board-live${connected ? ' is-live' : ''}`} role="status">
            <span className="board-live-dot" aria-hidden="true" />
            {connected ? 'Live' : 'Reconnecting, checking every 5 s'}
        </p>
    );

    if (loadError && orders === null) {
        return <p className="board-problem" role="alert">{loadError}</p>;
    }
    if (orders === null) {
        return <p className="board-message">Loading the board...</p>;
    }

    return (
        <>
            <div className="board-status-row">
                {liveNote}
                {loadError && <p className="board-problem board-problem--small" role="alert">{loadError}</p>}
            </div>
            {notice && (
                <div className="board-notice" role="alert">
                    <p>{notice}</p>
                    <button type="button" onClick={() => setNotice(null)}>OK</button>
                </div>
            )}
            <div className="board-columns">
                {COLUMNS.map((col) => {
                    const list = orders.filter((o) => o.status === col.status);
                    return (
                        <section key={col.status} className={`board-col board-col--${col.status}`} aria-label={col.title}>
                            <h2 className="board-col-head">
                                <span aria-hidden="true">{col.icon}</span> {col.title}
                                <span className="board-count">{list.length}</span>
                            </h2>
                            {list.length === 0 && <p className="board-empty">{col.empty}</p>}
                            {list.map((order) => (
                                <OwnerOrderCard
                                    key={order.id}
                                    order={order}
                                    now={now}
                                    busy={busyId === order.id}
                                    onAccept={(prep) => run(order, () => acceptOrder(order.id, prep))}
                                    onReject={(body) => run(order, () => rejectOrder(order.id, body))}
                                    onReady={() => run(order, () => markReady(order.id))}
                                    onCancel={(body) => run(order, () => cancelOrder(order.id, body))}
                                    onCancelRequest={(body) => run(order, () => requestCancellation(order.id, body))}
                                />
                            ))}
                        </section>
                    );
                })}
            </div>
        </>
    );
}

export default function OwnerBoardPage() {
    const { status, user } = useAuth();

    if (status === 'loading') {
        return <main className="board-page cartoon-page"><p className="board-note">Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return (
            <main className="board-page cartoon-page">
                <div className="board-note">
                    <p>Log in to see the kitchen board.</p>
                    <Link to="/login" state={{ from: '/owner/orders' }} className="board-login">Log in</Link>
                </div>
            </main>
        );
    }
    if (user?.role !== 'restaurant_owner') {
        return <main className="board-page cartoon-page"><p className="board-note">Only restaurant owners have a kitchen board.</p></main>;
    }
    return (
        <main className="board-page cartoon-page">
            <div className="board-wrap">
                <div className="board-top">
                    <div>
                        <h1>Kitchen board</h1>
                        <p className="board-subtitle">New orders on the left. Answer before the clock runs out.</p>
                    </div>
                    <RoleBadge />
                </div>
                {/* key: a different owner logging in on the same tab starts with a fresh board */}
                <Board key={user.id} />
            </div>
        </main>
    );
}
