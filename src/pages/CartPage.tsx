import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import { listAddresses, type Address } from '../api/addresses';
import type { Cart, CartLine } from '../api/cart';
import { formatPrice } from '../utils/formatPrice';
import { PlaceOrderButton } from '../components/PlaceOrderButton';

const MAX_QUANTITY = 50;   // the API limit for one line

const DELIVERY_ERROR_TEXT: Record<string, string> = {
    ADDRESS_OUT_OF_RANGE: 'This restaurant does not deliver that far. Choose a closer address.',
    NO_ROUTE: 'No road route was found to this address. Choose another address.',
    ROUTING_UNAVAILABLE: 'The delivery fee cannot be calculated right now.',
};

function messageFor(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'ITEM_UNAVAILABLE':
                return 'This item is not available right now.';
            case 'MENU_ITEM_NOT_FOUND':
                return 'This item is no longer on the menu.';
            case 'RESTAURANT_NOT_FOUND':
                return 'This restaurant no longer takes orders.';
            case 'ADDRESS_NOT_FOUND':
                return 'That address no longer exists.';
        }
    }
    return 'Something went wrong, try again';
}

// What still stops this cart from being ordered. An empty list means it is ready.
function blockersFor(cart: Cart): string[] {
    const list: string[] = [];
    if (!cart.restaurant) {
        list.push('This restaurant no longer takes orders.');
    } else if (!cart.restaurant.orderable) {
        list.push('The restaurant is closed right now.');
    }
    if (cart.items.some((line) => !line.available)) {
        list.push('Remove the items that are not available.');
    }
    if (!cart.meetsMinOrder) {
        const missing = formatPrice(cart.minOrderMinor - cart.subtotalMinor, cart.currency);
        const minimum = formatPrice(cart.minOrderMinor, cart.currency);
        list.push(`Your order subtotal has to be at least ${minimum} (delivery not included). Add ${missing} more in items.`);
    }
    if (!cart.address) {
        list.push('Choose a delivery address.');
    } else if (cart.totalMinor === null) {
        list.push('The delivery fee is not known yet.');
    }
    return list;
}

function addressText(a: Address): string {
    const label = a.label ? `${a.label}: ` : '';
    const isDefault = a.isDefault ? ' (default)' : '';
    return `${label}${a.street}, ${a.city}${isDefault}`;
}

export default function CartPage() {
    const { status, user } = useAuth();
    const { cart, refresh, setItem, removeItem, clear, setAddress } = useCart();
    const userId = user?.role === 'customer' ? user.id : null;

    const [addresses, setAddresses] = useState<Address[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Every time the page opens: fresh prices, availability and fee, and the addresses for the picker.
    useEffect(() => {
        if (userId === null) return;
        let cancelled = false;
        refresh().catch(() => {
            if (!cancelled) setError('Could not load your cart');
        });
        listAddresses()
            .then((list) => {
                if (!cancelled) setAddresses(list);
            })
            .catch(() => {
                if (!cancelled) setError('Could not load your addresses');
            });
        return () => {
            cancelled = true;
        };
    }, [userId, refresh]);

    // One change at a time: the quantity buttons compute "now + 1", which must read the latest cart.
    async function change(action: () => Promise<unknown>) {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(messageFor(err));
            // the newest request failed, so the context may still hold an older cart: load the real one
            refresh().catch(() => {});
        } finally {
            setBusy(false);
        }
    }

    function setQuantity(line: CartLine, restaurantId: string, quantity: number) {
        void change(() =>
            quantity === 0 ? removeItem(line.menuItemId) : setItem(line.menuItemId, restaurantId, quantity),
        );
    }

    function handleClear() {
        if (!window.confirm('Remove everything from your cart?')) return;
        void change(clear);
    }

    if (status === 'loading') {
        return <main><p>Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return <main><p><Link to="/login">Log in</Link> to see your cart.</p></main>;
    }
    if (userId === null) {
        return <main><p>Only customers have a cart.</p></main>;
    }
    if (cart === null) {
        return (
            <main>
                <h1>Your cart</h1>
                {error ? <p role="alert">{error}</p> : <p>Loading...</p>}
            </main>
        );
    }
    if (cart.items.length === 0) {
        return (
            <main>
                <h1>Your cart</h1>
                {error && <p role="alert">{error}</p>}
                <p>Your cart is empty. <Link to="/">Find a restaurant</Link></p>
            </main>
        );
    }

    const restaurant = cart.restaurant;
    const blockers = blockersFor(cart);

    return (
        <main>
            <h1>Your cart</h1>
            {restaurant && (
                <p>From <Link to={`/restaurants/${restaurant.id}`}>{restaurant.name}</Link></p>
            )}
            {error && <p role="alert">{error}</p>}

            <ul>
                {cart.items.map((line) => (
                    <li key={line.menuItemId}>
                        <strong>{line.name}</strong> {formatPrice(line.unitPriceMinor, line.currency)}
                        {!line.available && <em> (not available right now)</em>}
                        <div>
                            <button
                                type="button"
                                aria-label={`One less ${line.name}`}
                                disabled={busy || !restaurant}
                                onClick={() => restaurant && setQuantity(line, restaurant.id, line.quantity - 1)}
                            >
                                −
                            </button>
                            {' '}{line.quantity}{' '}
                            <button
                                type="button"
                                aria-label={`One more ${line.name}`}
                                disabled={busy || !restaurant || !line.available || line.quantity >= MAX_QUANTITY}
                                onClick={() => restaurant && setQuantity(line, restaurant.id, line.quantity + 1)}
                            >
                                +
                            </button>
                            {' '}{formatPrice(line.lineTotalMinor, line.currency)}{' '}
                            <button type="button" disabled={busy} onClick={() => void change(() => removeItem(line.menuItemId))}>
                                Remove
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
            <button type="button" disabled={busy} onClick={handleClear}>
                Empty the cart
            </button>

            <section>
                <h2>Deliver to</h2>
                {addresses === null ? (
                    <p>Loading addresses...</p>
                ) : addresses.length === 0 ? (
                    <p>You have no saved addresses yet.</p>
                ) : (
                    <label>
                        Address{' '}
                        <select
                            value={cart.address?.id ?? ''}
                            disabled={busy}
                            onChange={(e) => {
                                const id = e.target.value;
                                if (id) void change(() => setAddress(id));
                            }}
                        >
                            {!cart.address && <option value="">Choose an address</option>}
                            {addresses.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {addressText(a)}
                                </option>
                            ))}
                        </select>
                    </label>
                )}{' '}
                <Link to="/addresses">Manage addresses</Link>
            </section>

            <section>
                <h2>Summary</h2>
                <p>Subtotal: {formatPrice(cart.subtotalMinor, cart.currency)}</p>
                {cart.delivery && (
                    <p>
                        Delivery ({(cart.delivery.distanceM / 1000).toFixed(1)} km, about{' '}
                        {Math.ceil(cart.delivery.durationS / 60)} min): {formatPrice(cart.delivery.feeMinor, cart.currency)}
                    </p>
                )}
                {cart.deliveryError && (
                    <p role="alert">
                        {DELIVERY_ERROR_TEXT[cart.deliveryError] ?? 'The delivery fee cannot be calculated.'}{' '}
                        {cart.deliveryError === 'ROUTING_UNAVAILABLE' && (
                            <button type="button" disabled={busy} onClick={() => void change(refresh)}>
                                Try again
                            </button>
                        )}
                    </p>
                )}
                {cart.totalMinor !== null && (
                    <p><strong>Total: {formatPrice(cart.totalMinor, cart.currency)}</strong></p>
                )}
            </section>

            {blockers.length > 0 ? (
                <section>
                    <h2>Before you can order</h2>
                    <ul>
                        {blockers.map((text) => (
                            <li key={text}>{text}</li>
                        ))}
                    </ul>
                </section>
            ) : (
                 cart.totalMinor !== null && (
                    <PlaceOrderButton totalMinor={cart.totalMinor} currency={cart.currency} disabled={busy} />
                )
            )}
        </main>
    );
}