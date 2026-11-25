import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import {
    getBoard, acceptOrder, rejectOrder, markReady, cancelOrder, requestCancellation,
    type BoardOrder, type BoardStatus,
} from '../api/ownerOrders';
import { OwnerOrderCard } from '../components/OwnerOrderCard';
import { RoleBadge } from '../components/RoleBadge';
import { STATUS_TEXT } from '../utils/orderStatus';

const POLL_MS = 5000;   // new orders and courier pickups show up within 5 s (sockets come in M10)

const COLUMNS: { status: BoardStatus; title: string }[] = [
    { status: 'placed', title: 'New' },
    { status: 'accepted', title: 'Preparing' },
    { status: 'ready_for_pickup', title: 'Ready' },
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

    // Poll: the next request starts only after the previous one finished, so they never pile up.
    useEffect(() => {
        let cancelled = false;
        let timer: number | undefined;
        async function tick() {
            await load();
            if (!cancelled) timer = window.setTimeout(tick, POLL_MS);
        }
        void tick();
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [load]);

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

    if (loadError && orders === null) {
        return <p role="alert">{loadError}</p>;
    }
    if (orders === null) {
        return <p>Loading...</p>;
    }

    return (
        <>
            {loadError && <p role="alert">{loadError}</p>}
            {notice && (
                <p role="alert">
                    {notice} <button type="button" onClick={() => setNotice(null)}>OK</button>
                </p>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', alignItems: 'start' }}>
                {COLUMNS.map((col) => {
                    const list = orders.filter((o) => o.status === col.status);
                    return (
                        <section key={col.status}>
                            <h2>{col.title} ({list.length})</h2>
                            {list.length === 0 && <p>Nothing here.</p>}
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
        return <main><p>Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return <main><p><Link to="/login">Log in</Link> to see the kitchen board.</p></main>;
    }
    if (user?.role !== 'restaurant_owner') {
        return <main><p>Only restaurant owners have a kitchen board.</p></main>;
    }
    return (
        <main>
            <RoleBadge />
            <h1>Kitchen board</h1>
            {/* key: a different owner logging in on the same tab starts with a fresh board */}
            <Board key={user.id} />
        </main>
    );
}
