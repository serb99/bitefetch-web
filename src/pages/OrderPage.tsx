import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import { cancelOrder, getOrder, getOrderTracking, getOrderRoute, type Order, type OrderStatus,
         type OrderTracking, type OrderRoute } from '../api/orders';
import { CourierMap } from '../components/CourierMap';
import { DeliveredCelebration } from '../components/DeliveredCelebration';
import { PaymentSection } from '../components/PaymentSection';
import { RepeatOrderButton } from '../components/RepeatOrderButton';
import { formatPrice } from '../utils/formatPrice';
import { CANCEL_REASON_TEXT, STATUS_TEXT } from '../utils/orderStatus';

const dateTime = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });
const POLL_MS = 3000;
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
    
    // Until the order ends, ask every 3 s: the webhook, the restaurant, the courier and the sweeps
    // all change it on the server, and nothing tells the browser (sockets come in M10).
    // The next poll starts only after the previous one finished, so two requests never overlap.
    const isActive = order !== null && !FINAL_STATUSES.includes(order.status);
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
                timer = window.setTimeout(poll, POLL_MS);
            }
        }
        timer = window.setTimeout(poll, POLL_MS);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [orderId, isActive, applyOrder]);

    // pending_payment → cancelled/expired: the server put the items back in the cart
    // Reload the cart so the header badge and the cart page show them.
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
        if (before === 'pending_payment' && (order.status === 'cancelled' || order.status === 'expired')) {
            refreshCart().catch(() => {});
        }
        if (before !== null && before !== 'delivered' && order.status === 'delivered') {
            setJustDelivered(true);
        }
    }, [order, refreshCart]);

    if (error) {
        return <p role="alert">{error}</p>;
    }
    if (!order) {
        return <p>Loading order...</p>;
    }

    const address = order.deliveryAddress;

     return (
        <>
            <h1>Order {order.orderCode}</h1>
            <p><strong>{STATUS_TEXT[order.status]}</strong></p>
            <EndedNote order={order} />
            {canCancel(order) && <CustomerCancel order={order} onOrderChange={applyOrder} />}
            {TRACKED_STATUSES.includes(order.status) && <LiveTracking orderId={order.id} />}
            {order.status === 'delivered' && (
                <DeliveredCelebration animate={justDelivered} onFinished={goHome} />
            )}
            {FINAL_STATUSES.includes(order.status) && <RepeatOrderButton orderId={order.id} order={order} />}
            <p>
                From <Link to={`/restaurants/${order.restaurant.id}`}>{order.restaurant.name}</Link>, placed{' '}
                {dateTime.format(new Date(order.createdAt))}
            </p>

            <ul>
                {order.items.map((item, index) => (
                    // menuItemId can be null (item deleted later), so the position is part of the key
                    <li key={`${index}-${item.menuItemId}`}>
                        {item.quantity} × {item.name} {formatPrice(item.lineTotalMinor, order.currency)}
                    </li>
                ))}
            </ul>

            <p>Subtotal: {formatPrice(order.subtotalMinor, order.currency)}</p>
            <p>
                Delivery ({(order.deliveryDistanceM / 1000).toFixed(1)} km):{' '}
                {formatPrice(order.deliveryFeeMinor, order.currency)}
            </p>
            <p><strong>Total: {formatPrice(order.totalMinor, order.currency)}</strong></p>

            {order.status === 'pending_payment' && (
                <PaymentSection
                    order={order}
                    initialClientSecret={initialClientSecret}
                    onOrderChange={applyOrder}
                    onRefresh={reload}
                />
            )}

            <h2>Delivery address</h2>
            <p>
                {address.label && <>{address.label}: </>}
                {address.street}
                {address.details && `, ${address.details}`}, {address.city}
            </p>
        </>
    );
}

// The courier on a map. Polls its own endpoint (database only, cheap); the route is asked once per leg.
function LiveTracking({ orderId }: { orderId: string }) {
    const [tracking, setTracking] = useState<OrderTracking | null>(null);
    const [routeState, setRouteState] = useState<OrderRoute | null>(null);
    const lastRouteRequest = useRef<{ leg: string; at: number } | null>(null);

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
                timer = window.setTimeout(poll, POLL_MS);
            }
        }
        poll(); // the first one right away: the map should not wait 3 s

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [orderId]);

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
        return <p>Waiting for a courier to take your order...</p>;
    }

    const name = tracking.courier.firstName;
    return (
        <section>
            <p>
                {tracking.leg === 'to_restaurant'
                    ? `${name} is on the way to ${tracking.restaurant.name}`
                    : `${name} is bringing your order`}
            </p>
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
        <>
            <p>
                {reason && <>{reason} </>}
                {order.paymentStatus === 'voided' && <>The amount held on your card was released.</>}
            </p>
            {note && <blockquote>“{note}”</blockquote>}
        </>
    );
}

// Customer cancel after payment: T9 while the restaurant has not answered (placed), and T18 when the
// courier search gave up (no_courier) and nobody is assigned. A courier can accept at the same moment:
// the API then answers 409 ORDER_NOT_CANCELLABLE and the next poll shows the courier.
function canCancel(order: Order): boolean {
    if (order.status === 'placed') return true;
    return (order.status === 'accepted' || order.status === 'ready_for_pickup') && order.dispatchState === 'no_courier';
}

function CustomerCancel({ order, onOrderChange }: { order: Order; onOrderChange: (o: Order) => void }) {
    const [cancelling, setCancelling] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const noCourier = order.dispatchState === 'no_courier';

    async function handleCancel() {
        if (!window.confirm('Cancel this order? The amount held on your card will be released.')) {
            return;
        }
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

    return (
        <div>
            {noCourier && (
                <p>
                    We could not find a courier for your order yet. We keep trying as couriers come online;
                    you can wait or cancel it.
                </p>
            )}
            <button type="button" onClick={() => void handleCancel()} disabled={cancelling}>
                {cancelling ? 'Cancelling...' : 'Cancel order'}
            </button>
            {error && <p role="alert">{error}</p>}
        </div>
    );
}

export default function OrderPage() {
    const { id } = useParams<{ id: string }>();
    const location = useLocation();
    const { status, user } = useAuth();

    // Checkout (PlaceOrderButton) passes the secret along, so the form appears without another request.
    const initialClientSecret = (location.state as { clientSecret?: string | null } | null)?.clientSecret ?? null;

    if (status === 'loading') {
        return <main><p>Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return <main><p><Link to="/login">Log in</Link> to see your orders.</p></main>;
    }
    if (user?.role !== 'customer') {
        return <main><p>Only customers have orders.</p></main>;
    }
    if (!id) {
        return <main><p>Order not found</p></main>;
    }

    return (
        <main>
            <Link to="/orders">← All orders</Link>
            <OrderView key={id} orderId={id} initialClientSecret={initialClientSecret} />
        </main>
    );
}