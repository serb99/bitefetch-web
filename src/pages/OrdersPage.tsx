import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { listOrders, type OrderStatus, type OrderSummary } from '../api/orders';
import { RepeatOrderButton } from '../components/RepeatOrderButton';
import { formatPrice } from '../utils/formatPrice';
import { STATUS_TEXT } from '../utils/orderStatus';
import './OrdersPage.css';

const PAGE_SIZE = 20;
// Finished orders can be repeated; an active one is still on its way
const FINAL_STATUSES: OrderStatus[] = ['delivered', 'cancelled', 'rejected', 'expired'];

const dateTime = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });

export default function OrdersPage() {
    const { status, user } = useAuth();
    const userId = user?.role === 'customer' ? user.id : null;

    const [orders, setOrders] = useState<OrderSummary[] | null>(null);
    // A full page means there may be more; a shorter one means we reached the oldest order.
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // First page: the newest orders.
    useEffect(() => {
        if (userId === null) return;
        let cancelled = false;
        listOrders(PAGE_SIZE)
            .then((page) => {
                if (cancelled) return;
                setOrders(page);
                setHasMore(page.length === PAGE_SIZE);
            })
            .catch(() => {
                if (!cancelled) setError('Could not load your orders');
            });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    async function loadMore() {
        if (!orders || orders.length === 0) return;
        const before = orders[orders.length - 1].id;   // the oldest order we have
        setLoadingMore(true);
        setError(null);
        try {
            const page = await listOrders(PAGE_SIZE, before);
            setOrders((current) => [...(current ?? []), ...page]);
            setHasMore(page.length === PAGE_SIZE);
        } catch {
            setError('Could not load more orders, try again');
        } finally {
            setLoadingMore(false);
        }
    }

    // Prefix olist- (order- is the order page, orders- the header button)
    const frame = (children: ReactNode) => (
        <main className="olist-page cartoon-page">
            <div className="olist-wrap">{children}</div>
        </main>
    );

    if (status === 'loading') {
        return frame(<p className="olist-message">Loading...</p>);
    }
    if (status === 'anonymous') {
        return frame(
            <p className="olist-message"><Link to="/login" state={{ from: '/orders' }}>Log in</Link> to see your orders.</p>,
        );
    }
    if (userId === null) {
        return frame(<p className="olist-message">Only customers have orders.</p>);
    }

    return frame(
        <>
            <h1 className="olist-title">My orders</h1>
            {error && <p className="olist-alert" role="alert">{error}</p>}
            {orders === null && !error && <p className="olist-message">Loading...</p>}
            {orders?.length === 0 && (
                <div className="olist-empty">
                    <p>No orders yet. Hungry?</p>
                    <Link to="/" className="olist-cta">Find a restaurant</Link>
                </div>
            )}
            {orders && orders.length > 0 && (
                <ul className="olist-items">
                    {orders.map((o) => (
                        <li key={o.id} className="olist-item">
                            {/* the whole top of the card opens the order */}
                            <Link to={`/orders/${o.id}`} className="olist-link">
                                <span className="olist-top">
                                    <strong className="olist-restaurant">{o.restaurantName}</strong>
                                    <span className={`olist-status olist-status--${o.status}`}>{STATUS_TEXT[o.status]}</span>
                                </span>
                                <span className="olist-meta">
                                    {o.orderCode} · {dateTime.format(new Date(o.createdAt))} · {o.itemCount}{' '}
                                    {o.itemCount === 1 ? 'product' : 'products'}
                                </span>
                                <span className="olist-total">{formatPrice(o.totalMinor, o.currency)} →</span>
                            </Link>
                            {FINAL_STATUSES.includes(o.status) && (
                                <div className="olist-repeat"><RepeatOrderButton orderId={o.id} /></div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {hasMore && (
                <button type="button" className="olist-more" onClick={() => void loadMore()} disabled={loadingMore}>
                    {loadingMore ? 'Loading...' : 'Load more'}
                </button>
            )}
        </>,
    );
}