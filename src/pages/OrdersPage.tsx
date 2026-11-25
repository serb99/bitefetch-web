import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { listOrders, type OrderStatus, type OrderSummary } from '../api/orders';
import { RepeatOrderButton } from '../components/RepeatOrderButton';
import { formatPrice } from '../utils/formatPrice';
import { STATUS_TEXT } from '../utils/orderStatus';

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

    if (status === 'loading') {
        return <main><p>Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return <main><p><Link to="/login">Log in</Link> to see your orders.</p></main>;
    }
    if (userId === null) {
        return <main><p>Only customers have orders.</p></main>;
    }

    return (
        <main>
            <h1>My orders</h1>
            {error && <p role="alert">{error}</p>}
            {orders === null && !error && <p>Loading...</p>}
            {orders?.length === 0 && (
                <p>No orders yet. <Link to="/">Find a restaurant</Link></p>
            )}
            {orders && orders.length > 0 && (
                <ul>
                    {orders.map((o) => (
                        <li key={o.id}>
                            <Link to={`/orders/${o.id}`}>
                                <strong>{o.orderCode}</strong> {o.restaurantName}
                            </Link>
                            <div>
                                {dateTime.format(new Date(o.createdAt))} · {o.itemCount}{' '}
                                {o.itemCount === 1 ? 'product' : 'products'} · {formatPrice(o.totalMinor, o.currency)} ·{' '}
                                {STATUS_TEXT[o.status]}
                            </div>
                            {FINAL_STATUSES.includes(o.status) && <RepeatOrderButton orderId={o.id} />}
                        </li>
                    ))}
                </ul>
            )}
            {hasMore && (
                <button type="button" onClick={() => void loadMore()} disabled={loadingMore}>
                    {loadingMore ? 'Loading...' : 'Load more'}
                </button>
            )}
        </main>
    );
}