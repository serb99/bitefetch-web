import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createOrder, type DeliveryMode } from '../api/orders';
import { ApiError } from '../api/http';
import { useCart } from '../cart/useCart';
import { formatPrice } from '../utils/formatPrice';

// One checkout attempt: its Idempotency-Key and what it was sent with.
interface Attempt {
    key: string;
    totalMinor: number;
    deliveryMode: DeliveryMode;
}

// A 4xx answer means the server checked and refused: nothing was saved, so the next click is a new attempt.
// Anything else (no answer at all, 5xx, nginx 502) leaves the outcome unknown: the next click is a retry.
function isRefusal(err: unknown): boolean {
    return err instanceof ApiError && err.status >= 400 && err.status < 500;
}

function unavailableNames(details: unknown): string {
    const items = (details as { items?: { name: string }[] } | null)?.items ?? [];
    return items.map((item) => item.name).join(', ');
}

function messageFor(err: unknown, currency: string): string {
    if (!(err instanceof ApiError)) {
        return 'Could not reach the server. Press "Place order" again: if the order already went through, you will see it, not a second one.';
    }
    switch (err.code) {
        case 'PRICE_CHANGED':
            return 'The price changed. Check the new total and place the order again.';
        case 'RESTAURANT_CLOSED':
            return 'The restaurant closed in the meantime.';
        case 'RESTAURANT_UNAVAILABLE':
            return 'This restaurant does not take orders anymore.';
        case 'ITEM_UNAVAILABLE': {
            const names = unavailableNames(err.details);
            return names
                ? `Not available anymore: ${names}. Remove them to continue.`
                : 'Some items are not available anymore.';
        }
        case 'MIN_ORDER_NOT_MET': {
            const d = err.details as { minOrderMinor?: number; subtotalMinor?: number } | null;
            if (d?.minOrderMinor != null && d.subtotalMinor != null) {
                const minimum = formatPrice(d.minOrderMinor, currency);
                const missing = formatPrice(d.minOrderMinor - d.subtotalMinor, currency);
                return `Your order subtotal has to be at least ${minimum} (delivery not included). Add ${missing} more in items.`;
            }
            return 'Your order subtotal is below the minimum (delivery not included). Add more items.';
        }
        case 'ADDRESS_OUT_OF_RANGE':
            return 'This restaurant does not deliver that far. Choose a closer address.';
        case 'NO_ROUTE':
            return 'No road route was found to this address. Choose another address.';
        case 'ROUTING_UNAVAILABLE':
            return 'The delivery fee cannot be calculated right now. Try again in a moment.';
        case 'CART_EMPTY':
            return 'Your cart is empty.';
        case 'CART_NO_ADDRESS':
            return 'Choose a delivery address first.';
        case 'NO_COURIER_NEARBY':
            return 'No couriers are available near this restaurant right now. Try again in a few minutes, or choose robot delivery if it is offered.';
        case 'ROBOTS_UNAVAILABLE':
            return 'Robot delivery is not available right now. Choose a courier instead.';
    }
    return 'Something went wrong, try again.';
}

interface PlaceOrderButtonProps {
    totalMinor: number;   // the total the customer sees for this mode; the server must agree (else PRICE_CHANGED)
    deliveryMode: DeliveryMode;
    currency: string;
    disabled: boolean;    // the cart page is changing the cart right now
}

export function PlaceOrderButton({ totalMinor, deliveryMode, currency, disabled }: PlaceOrderButtonProps) {
    const navigate = useNavigate();
    const { refresh } = useCart();
    // The attempt whose outcome is unknown (no answer, 5xx). null: the next click starts a new attempt.
    const pending = useRef<Attempt | null>(null);
    const [placing, setPlacing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handlePlace() {
        // Same total and mode as the unknown attempt: this click is its retry, so it reuses the key.
        // Anything different: the cart or the choice changed since, so this is a new attempt with a new key
        // (a reused key would get the FIRST request's order back, not this one).
        let attempt = pending.current;
        if (attempt === null || attempt.totalMinor !== totalMinor || attempt.deliveryMode !== deliveryMode) {
            attempt = { key: crypto.randomUUID(), totalMinor, deliveryMode };
            pending.current = attempt;
        }
        const { key } = attempt;

        setPlacing(true);
        setError(null);
        try {
            const order = await createOrder(totalMinor, deliveryMode, key);   // 201 new, or 200 the order of this key
            pending.current = null;
            refresh().catch(() => {});                          // the server emptied the cart: header back to 0
            // The payment form needs this secret; passing it saves the order page a request to the API and Stripe.
            // null (Stripe was down at checkout): the order page asks GET /orders/:id/payment itself.
            navigate(`/orders/${order.id}`, { state: { clientSecret: order.clientSecret } });
        } catch (err) {
            setError(messageFor(err, currency));
            if (isRefusal(err)) {
                pending.current = null;
                refresh().catch(() => {});   // show the cart as the server sees it now: new total, closed, ...
            }
        } finally {
            setPlacing(false);
        }
    }

    return (
        <section>
            <button type="button" onClick={() => void handlePlace()} disabled={disabled || placing}>
                {placing ? 'Placing order...' : `Place order · ${formatPrice(totalMinor, currency)}`}
            </button>
            {error && <p role="alert">{error}</p>}
        </section>
    );
}