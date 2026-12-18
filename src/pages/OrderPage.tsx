import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import { cancelOrder, getOrder, getOrderTracking, getOrderRoute, type Order, type OrderStatus,
         type OrderTracking, type OrderRoute } from '../api/orders';
import { useSocketEvent, useWatchOrder } from '../realtime/useRealtime';
import { startOrderChat } from '../api/chat';
import { CourierMap } from '../components/CourierMap';
import { DeliveredCelebration } from '../components/DeliveredCelebration';
import { PaymentSection } from '../components/PaymentSection';
import { RepeatOrderButton } from '../components/RepeatOrderButton';
import { formatPrice } from '../utils/formatPrice';
import { CANCEL_REASON_TEXT, STATUS_TEXT } from '../utils/orderStatus';
import './OrderPage.css';
import { useConfirm } from '../confirm/useConfirm';

const dateTime = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });
// Live (the socket watches this order): events bring every change, the poll is only a safety net.
// Not live (socket down, or the API refused the watch): poll every 3 s, as before the sockets.
const LIVE_POLL_MS = 30_000;
const FALLBACK_POLL_MS = 3000;
// The order never changes again: stop polling
const FINAL_STATUSES: OrderStatus[] = ['delivered', 'cancelled', 'rejected', 'expired'];
// A courier can be on the order: show the live tracking
const TRACKED_STATUSES: OrderStatus[] = ['accepted', 'ready_for_pickup', 'picked_up'];
// A route that came back null (no position yet, OSRM down) is asked again at most this often
const ROUTE_RETRY_MS = 15_000;

function messageFor(err: unknown): string {
    if (err instanceof ApiError && (err.code === 'ORDER_NOT_FOUND' || err.code === 'VALIDATION_ERROR')) {
        return 'Order not found';
    }
    return 'Could not load the order, try again';
}

// An order never returns to pending_payment once it left it.
// So an answer saying pending_payment, arriving after a later state, is old
function newer(prev: Order | null, next: Order): Order {
    if (prev && prev.status !== 'pending_payment' && next.status === 'pending_payment') {
        return prev;
    }
    return next;
}

function OrderView({ orderId, initialClientSecret }: { orderId: string; initialClientSecret: string | null }) {
    const { refresh: refreshCart } = useCart();
    const navigate = useNavigate();
    // After the full-screen celebration: back to Home to order again. A push, not a replace,
    // so Back still returns to this order (which then shows only the "Order completed!" card).
    const goHome = useCallback(() => navigate('/'), [navigate]);
    const [order, setOrder] = useState<Order | null>(null);
    const [error, setError] = useState<string | null>(null);

     // Every new version of the order goes through here (first load, polls, cancel answer).
    const applyOrder = useCallback((next: Order) => {
        setOrder((prev) => newer(prev, next));
    }, []);
    const reload = useCallback(() => {
        getOrder(orderId).then(applyOrder).catch(() => {});
    }, [orderId, applyOrder]);

    useEffect(() => {
        let cancelled = false;
        getOrder(orderId)
            .then((data) => {
                if (!cancelled) applyOrder(data);
            })
            .catch((err) => {
                if (!cancelled) setError(messageFor(err));
            });
        return () => {
            cancelled = true;
        };
    }, [orderId, applyOrder]);
    
    // Until the order ends: watch it over the socket. Every change (webhook, restaurant, courier, sweeps)
    // then arrives as order.updated, and the page reloads the order over HTTP (the event is only a nudge).
    const isActive = order !== null && !FINAL_STATUSES.includes(order.status);
    const live = useWatchOrder(orderId, isActive);
    useSocketEvent('order.updated', (event) => {
        if (event.orderId === orderId) reload();
    });
    // Just became live (first connect or a reconnect): reload once, for whatever changed while we were not
    useEffect(() => {
        if (live) reload();
    }, [live, reload]);

    // And still poll until the order ends: every 30 s while live (in case an event was lost), every 3 s
    // when the socket does not work. The next poll starts only after the previous one finished.
    const pollMs = live ? LIVE_POLL_MS : FALLBACK_POLL_MS;
    useEffect(() => {
        if (!isActive) {
            return;
        }
        let cancelled = false;
        let timer: number | undefined;

        async function poll() {
            try {
                const next = await getOrder(orderId);
                if (!cancelled) applyOrder(next);
            } catch {
                // a missed poll is fine: the next one tries again
            }
            if (!cancelled) {
                timer = window.setTimeout(poll, pollMs);
            }
        }
        timer = window.setTimeout(poll, pollMs);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [orderId, isActive, applyOrder, pollMs]);

    // The server put the items back in the cart (only into an empty one):
    //   pending_payment → cancelled / expired (T5, T4), and → rejected (T7 restaurant reject, T8 accept timeout).
    // Reload the cart so the header badge and the cart page show them. For rejected, any earlier status seen on
    // this page counts (not only placed): a missed update could make the page jump from pending_payment to rejected.
    // Also: saw it change to delivered while the page was open → play the celebration (once).
    // An order that was already delivered when the page opened shows only the message.
    const previousStatus = useRef<OrderStatus | null>(null);
    const [justDelivered, setJustDelivered] = useState(false);
    useEffect(() => {
        if (!order) {
            return;
        }
        const before = previousStatus.current;
        previousStatus.current = order.status;
        const cartRestored =
            (before === 'pending_payment' && (order.status === 'cancelled' || order.status === 'expired'))
            || (before !== null && before !== 'rejected' && order.status === 'rejected');
        if (cartRestored) {
            refreshCart().catch(() => {});
        }
        if (before !== null && before !== 'delivered' && order.status === 'delivered') {
            setJustDelivered(true);
        }
    }, [order, refreshCart]);

    if (error) {
        return <p className="order-message order-alert" role="alert">{error}</p>;
    }
    if (!order) {
        return <p className="order-message">Loading order...</p>;
    }

    const address = order.deliveryAddress;
    const paying = order.status === 'pending_payment';

    // What was ordered, the money and where it goes: the same card for every status
    const summary = (
        <section className="order-card order-summary" aria-label="Order summary">
            <h2>Your order</h2>
            <ul className="order-items">
                {order.items.map((item, index) => (
                    // menuItemId can be null (item deleted later), so the position is part of the key
                    <li key={`${index}-${item.menuItemId}`}>
                        <span className="order-item-qty">{item.quantity}×</span>
                        <span className="order-item-name">{item.name}</span>
                        <span className="order-item-price">{formatPrice(item.lineTotalMinor, order.currency)}</span>
                    </li>
                ))}
            </ul>
            <dl className="order-totals">
                <div>
                    <dt>Subtotal</dt>
                    <dd>{formatPrice(order.subtotalMinor, order.currency)}</dd>
                </div>
                <div>
                    <dt>
                        {order.deliveryMode === 'robot' ? 'Robot delivery' : 'Delivery'}
                        <span className="order-muted"> · {(order.deliveryDistanceM / 1000).toFixed(1)} km</span>
                    </dt>
                    <dd>{formatPrice(order.deliveryFeeMinor, order.currency)}</dd>
                </div>
                <div className="order-total">
                    <dt>Total</dt>
                    <dd>{formatPrice(order.totalMinor, order.currency)}</dd>
                </div>
            </dl>
            <div className="order-address">
                <h3>📍 Delivery address</h3>
                <p>
                    {address.label && <strong>{address.label}: </strong>}
                    {address.street}
                    {address.details && `, ${address.details}`}, {address.city}
                </p>
            </div>
        </section>
    );

    return (
        <>
            <header className="order-card order-head">
                <div className="order-head-top">
                    <h1>Order {order.orderCode}</h1>
                    <span className={`order-status order-status--${order.status}`}>{STATUS_TEXT[order.status]}</span>
                </div>
                <p className="order-from">
                    from <Link to={`/restaurants/${order.restaurant.id}`}>{order.restaurant.name}</Link>
                    {' · '}placed {dateTime.format(new Date(order.createdAt))}
                </p>
            </header>

            {paying ? (
                // Waiting for payment: what you pay for | the payment
                <div className="order-layout">
                    {summary}
                    <PaymentSection
                        order={order}
                        initialClientSecret={initialClientSecret}
                        onOrderChange={applyOrder}
                        onRefresh={reload}
                    />
                </div>
            ) : (
                // Every other status: its own parts, then the summary
                <div className="order-stack">
                    <EndedNote order={order} />
                    <OrderActions order={order} onOrderChange={applyOrder} />
                    {TRACKED_STATUSES.includes(order.status) && <LiveTracking orderId={order.id} live={live} />}
                    {order.status === 'delivered' && (
                        <DeliveredCelebration animate={justDelivered} onFinished={goHome} />
                    )}
                    {summary}
                </div>
            )}
        </>
    );
}

// The courier on a map. Live: the order's room brings courier.position (moves the marker, no request) and
// order.updated (a new courier or a new leg: reload the tracking). Polls its own endpoint as a safety net
// (30 s live, 3 s otherwise; database only, cheap); the route is asked once per leg.
// `live` comes from OrderView, which watches the order's room.
function LiveTracking({ orderId, live }: { orderId: string; live: boolean }) {
    const [tracking, setTracking] = useState<OrderTracking | null>(null);
    const [routeState, setRouteState] = useState<OrderRoute | null>(null);
    const lastRouteRequest = useRef<{ leg: string; at: number } | null>(null);

    useSocketEvent('courier.position', (event) => {
        if (event.orderId !== orderId) return;
        setTracking((prev) => {
            // No courier known yet: the order.updated that assigned one reloads the tracking anyway
            if (!prev?.courier) return prev;
            const position = { lat: event.lat, lng: event.lng, headingDeg: event.headingDeg, ageS: 0, stale: false };
            return { ...prev, courier: { ...prev.courier, position } };
        });
    });
    useSocketEvent('order.updated', (event) => {
        if (event.orderId === orderId) {
            getOrderTracking(orderId).then(setTracking).catch(() => {});
        }
    });

    const pollMs = live ? LIVE_POLL_MS : FALLBACK_POLL_MS;
    useEffect(() => {
        let cancelled = false;
        let timer: number | undefined;

        async function poll() {
            try {
                const next = await getOrderTracking(orderId);
                if (!cancelled) setTracking(next);
            } catch {
                // a missed poll is fine: the next one tries again
            }
            if (!cancelled) {
                timer = window.setTimeout(poll, pollMs);
            }
        }
        // The first one right away: the map should not wait. Also when `live` changes (this effect runs
        // again), which doubles as the reload after a reconnect.
        poll();

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [orderId, pollMs]);

    // Runs after every poll, but asks the API only when the leg changed, or when the route
    // came back null and the last try is older than ROUTE_RETRY_MS.
    const leg = tracking?.leg ?? null;
    useEffect(() => {
        if (!leg) {
            return;
        }
        if (routeState?.leg === leg && routeState.route !== null) {
            return; // we already have this leg's road
        }
        const last = lastRouteRequest.current;
        if (last && last.leg === leg && Date.now() - last.at < ROUTE_RETRY_MS) {
            return;
        }
        lastRouteRequest.current = { leg, at: Date.now() };
        // No `cancelled` flag here on purpose: the answer is stored with its own leg, so a late
        // one can never be drawn on the wrong leg, and dropping it would only waste an OSRM call.
        getOrderRoute(orderId).then(setRouteState).catch(() => {});
    }, [orderId, leg, tracking, routeState]);

    if (!tracking) {
        return null;
    }
    if (!tracking.leg || !tracking.courier) {
        return (
            <section className="order-card order-track order-track--waiting" aria-live="polite">
                <span className="order-track-icon" aria-hidden="true">🔎</span>
                <p>Waiting for a courier to take your order...</p>
                <span className="order-track-dots" aria-hidden="true"><span /><span /><span /></span>
            </section>
        );
    }

    // A robot's "first name" is its code: say what it is, and that it will not climb the stairs
    const { firstName, isRobot } = tracking.courier;
    const name = isRobot ? `Robot ${firstName}` : firstName;
    const toCustomer = tracking.leg === 'to_customer';
    const stale = tracking.courier.position?.stale ?? false;
    return (
        <section className="order-card order-track" aria-label="Live tracking">
            <div className="order-track-head">
                <span className="order-track-icon" aria-hidden="true">{isRobot ? '🤖' : toCustomer ? '🛵' : '🍳'}</span>
                <div>
                    <h2>{toCustomer ? 'On the way to you' : 'Heading to the restaurant'}</h2>
                    <p className="order-track-line">
                        {toCustomer
                            ? `${name} is bringing your order`
                            : `${name} is on the way to ${tracking.restaurant.name}`}
                    </p>
                </div>
                {/* Live dot: green while the position is fresh, grey when it is old */}
                <span className={`order-track-live${stale ? ' is-stale' : ''}`}>
                    <span aria-hidden="true" />
                    {stale ? 'Signal lost' : 'Live'}
                </span>
            </div>
            {toCustomer && isRobot && (
                <p className="order-track-note">
                    🤖 It can't come up to your door: go out and meet it on the street outside your address.
                </p>
            )}
            <CourierMap
                tracking={tracking}
                route={routeState?.leg === tracking.leg ? routeState.route : null}
            />
        </section>
    );
}

// Why the order ended, and what happens to the money and the cart.
// Why the order ended, the restaurant's note, and what happened to the money.
// (The Repeat order button below it replaces the old "go to your cart" link: the server restores the cart
// only for some endings, and only into an empty cart.)
function EndedNote({ order }: { order: Order }) {
    if (order.status !== 'cancelled' && order.status !== 'expired' && order.status !== 'rejected') {
        return null;
    }
    const reason = order.cancelReason ? CANCEL_REASON_TEXT[order.cancelReason] : undefined;
    // The admin's reason is written for the audit trail, not for the customer
    const note = order.cancelReason !== 'admin_cancelled' ? order.cancelNote : null;
    return (
        <section className="order-card order-ended" aria-label="Why the order ended">
            <p>
                {reason && <strong>{reason} </strong>}
                {order.paymentStatus === 'voided' && <>The amount held on your card was released.</>}
            </p>
            {note && <blockquote>“{note}”</blockquote>}
        </section>
    );
}

// One line under the order header: what is happening now (the ended statuses have EndedNote instead)
const STATUS_HINT: Partial<Record<OrderStatus, string>> = {
    placed: 'The restaurant has your order and will confirm it in a few minutes.',
    accepted: 'The kitchen is preparing your food.',
    ready_for_pickup: 'Your food is ready and waiting for the courier.',
    picked_up: 'Your order is on its way to you.',
    delivered: 'Delivered. Enjoy your meal!',
};

// Chat and cancel in one card. The chat button shows for every status after payment (the server decides whether a chat
// can still start); cancel only while canCancel. The no-courier note explains why cancelling is offered again.
function OrderActions({ order, onOrderChange }: { order: Order; onOrderChange: (o: Order) => void }) {
    const hint = STATUS_HINT[order.status];
    const cancellable = canCancel(order);
    const noCourier = cancellable && order.dispatchState === 'no_courier';
    return (
        <section className="order-card order-actions" aria-label="What you can do">
            {hint && <p className="order-hint">{hint}</p>}
            {noCourier && (
                <p className="order-note">
                    We could not find a courier for your order yet. We keep trying as couriers come online;
                    you can wait or cancel it.
                </p>
            )}
            <div className="order-actions-row">
                {/* An ended order: ordering it again is the main action, so it comes first (styled from OrderPage.css) */}
                {FINAL_STATUSES.includes(order.status) && (
                    <div className="order-action order-repeat">
                        <RepeatOrderButton orderId={order.id} order={order} />
                    </div>
                )}
                <ChatWithRestaurant orderId={order.id} />
                {cancellable && <CustomerCancel order={order} onOrderChange={onOrderChange} />}
            </div>
            {order.status === 'placed' && (
                <p className="order-muted order-cancel-hint">You can cancel until the restaurant accepts it.</p>
            )}
        </section>
    );
}

// Customer cancel after payment: while the restaurant has not answered (placed), and when the
// courier search gave up (no_courier) and nobody is assigned. A courier can accept at the same moment:
// the API then answers 409 ORDER_NOT_CANCELLABLE and the next poll shows the courier.
function canCancel(order: Order): boolean {
    if (order.status === 'placed') return true;
    return (order.status === 'accepted' || order.status === 'ready_for_pickup') && order.dispatchState === 'no_courier';
}

// Opens (or starts) the order chat with the restaurant. The server decides whether it is still possible:
// paid, and active or ended less than 24 h ago (an existing chat always opens, read-only after that).
function ChatWithRestaurant({ orderId }: { orderId: string }) {
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function open() {
        setBusy(true);
        setError(null);
        try {
            const chat = await startOrderChat(orderId);
            navigate(`/chats/${chat.id}`);
        } catch (err) {
            setError(err instanceof ApiError && err.code === 'CHAT_NOT_AVAILABLE'
                ? err.message
                : 'Could not open the chat, try again.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="order-action">
            <button type="button" className="order-btn order-btn--chat" onClick={() => void open()} disabled={busy}>
                <span aria-hidden="true">💬</span> {busy ? 'Opening...' : 'Chat with the restaurant'}
            </button>
            {error && <p className="order-alert" role="alert">{error}</p>}
        </div>
    );
}

function CustomerCancel({ order, onOrderChange }: { order: Order; onOrderChange: (o: Order) => void }) {
    const confirm = useConfirm();
    const [cancelling, setCancelling] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleCancel() {
        const sure = await confirm({
            title: 'Cancel this order?',
            message: 'The amount held on your card is released.',
            confirmLabel: 'Cancel order',
            cancelLabel: 'Keep it',
            tone: 'danger',
            icon: '🧾',
        });
        if (!sure) return;
        setCancelling(true);
        setError(null);
        try {
            onOrderChange(await cancelOrder(order.id));
        } catch (err) {
            if (err instanceof ApiError && err.code === 'ORDER_NOT_CANCELLABLE') {
                // the API's message says why: "A courier just accepted this order" or
                // "This order can no longer be cancelled"; the next poll shows the new state
                setError(`${err.message}.`);
            } else {
                setError('Could not cancel the order, try again.');
            }
        } finally {
            setCancelling(false);
        }
    }

    // (the no-courier note is in OrderActions, above the buttons)
    return (
        <div className="order-action">
            <button type="button" className="order-btn order-btn--cancel" onClick={() => void handleCancel()} disabled={cancelling}>
                {cancelling ? 'Cancelling...' : 'Cancel order'}
            </button>
            {error && <p className="order-alert" role="alert">{error}</p>}
        </div>
    );
}

export default function OrderPage() {
    const { id } = useParams<{ id: string }>();
    const location = useLocation();
    const { status, user } = useAuth();

    // Checkout (PlaceOrderButton) passes the secret along, so the form appears without another request.
    const initialClientSecret = (location.state as { clientSecret?: string | null } | null)?.clientSecret ?? null;

    const frame = (children: ReactNode) => (
        <main className="order-page cartoon-page">
            <div className="order-wrap">{children}</div>
        </main>
    );

    if (status === 'loading') {
        return frame(<p className="order-message">Loading...</p>);
    }
    if (status === 'anonymous') {
        return frame(
            <p className="order-message">
                <Link to="/login" state={{ from: location.pathname }}>Log in</Link> to see your orders.
            </p>,
        );
    }
    if (user?.role !== 'customer') {
        return frame(<p className="order-message">Only customers have orders.</p>);
    }
    if (!id) {
        return frame(<p className="order-message">Order not found</p>);
    }

    return frame(
        <>
            <Link to="/orders" className="order-back">← All orders</Link>
            <OrderView key={id} orderId={id} initialClientSecret={initialClientSecret} />
        </>,
    );
}