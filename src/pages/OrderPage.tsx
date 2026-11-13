import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { ApiError } from '../api/http';
import { getOrder, type Order } from '../api/orders';
import { formatPrice } from '../utils/formatPrice';
import { STATUS_TEXT } from '../utils/orderStatus';

const dateTime = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short' });
const timeOnly = new Intl.DateTimeFormat('ro-RO', { timeStyle: 'short' });

function messageFor(err: unknown): string {
    if (err instanceof ApiError && (err.code === 'ORDER_NOT_FOUND' || err.code === 'VALIDATION_ERROR')) {
        return 'Order not found';
    }
    return 'Could not load the order, try again';
}

function OrderView({ orderId }: { orderId: string }) {
    const [order, setOrder] = useState<Order | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        getOrder(orderId)
            .then((data) => {
                if (!cancelled) setOrder(data);
            })
            .catch((err) => {
                if (!cancelled) setError(messageFor(err));
            });
        return () => {
            cancelled = true;
        };
    }, [orderId]);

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
            <p>
                <strong>{STATUS_TEXT[order.status]}</strong>
                {order.status === 'pending_payment' &&
                    ` (pay before ${timeOnly.format(new Date(order.paymentExpiresAt))})`}
            </p>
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

            <h2>Delivery address</h2>
            <p>
                {address.label && <>{address.label}: </>}
                {address.street}
                {address.details && `, ${address.details}`}, {address.city}
            </p>
        </>
    );
}

export default function OrderPage() {
    const { id } = useParams<{ id: string }>();
    const { status, user } = useAuth();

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
            <OrderView key={id} orderId={id} />
        </main>
    );
}