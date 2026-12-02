import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import { listAddresses, type Address } from '../api/addresses';
import type { Cart, CartLine, RobotVehicle } from '../api/cart';
import type { DeliveryMode } from '../api/orders';
import { formatPrice } from '../utils/formatPrice';
import { PlaceOrderButton } from '../components/PlaceOrderButton';
import { Logo } from '../components/Logo';
import './CartPage.css';
import { useConfirm } from '../confirm/useConfirm';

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

const ROBOT_TEXT: Record<RobotVehicle, string> = {
    robot: 'Sidewalk robot',
    robot_car: 'Robot car',
};

function km(distanceM: number): string {
    return `${(distanceM / 1000).toFixed(1)} km`;
}

function minutes(seconds: number): string {
    return `${Math.ceil(seconds / 60)} min`;
}

function addressText(a: Address): string {
    const label = a.label ? `${a.label}: ` : '';
    const isDefault = a.isDefault ? ' (default)' : '';
    return `${label}${a.street}, ${a.city}${isDefault}`;
}

export default function CartPage() {
    const { status, user } = useAuth();
    const { cart, refresh, setItem, removeItem, clear, setAddress } = useCart();
    const confirm = useConfirm();
    const userId = user?.role === 'customer' ? user.id : null;

    const [addresses, setAddresses] = useState<Address[] | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // What the customer picked. The mode actually used is computed below: a robot choice falls back
    // to 'human' while the cart offers no robot (new address out of robot range, robots off).
    const [choice, setChoice] = useState<DeliveryMode>('human');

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

    async function handleClear() {
        const sure = await confirm({
            title: 'Empty your cart?',
            message: 'Every dish is removed. Your delivery address stays.',
            confirmLabel: 'Empty the cart',
            cancelLabel: 'Keep it',
            tone: 'danger',
            icon: '🛒',
        });
        if (!sure) return;
        void change(clear);
    }

    // The page frame (background, width) around every state below
    const frame = (children: ReactNode) => (
        <main className="cart-page cartoon-page">
            <div className="cart-wrap">{children}</div>
        </main>
    );

    if (status === 'loading') {
        return frame(<p className="cart-message">Loading...</p>);
    }
    if (status === 'anonymous') {
        return frame(
            <div className="cart-card cart-empty">
                <h1>Your cart</h1>
                <p>Log in to see your cart.</p>
                <Link to="/login" state={{ from: '/cart' }} className="cart-cta cart-cta--primary">Log in</Link>
            </div>,
        );
    }
    if (userId === null) {
        return frame(<p className="cart-message">Only customers have a cart.</p>);
    }
    if (cart === null) {
        return frame(
            <>
                <h1 className="cart-title">Your cart</h1>
                {error ? <p className="cart-alert" role="alert">{error}</p> : <p className="cart-message">Loading...</p>}
            </>,
        );
    }
    if (cart.items.length === 0) {
        return frame(
            <div className="cart-card cart-empty">
                <div className="cart-empty-mascot" aria-hidden="true">
                    <Logo size={84} />
                </div>
                <h1>Your cart is empty</h1>
                {error && <p className="cart-alert" role="alert">{error}</p>}
                <p>Hungry? Pick a restaurant and add something tasty.</p>
                <Link to="/" className="cart-cta cart-cta--primary">Find a restaurant</Link>
            </div>,
        );
    }

    const restaurant = cart.restaurant;
    const blockers = blockersFor(cart);
    const robot = cart.robotDelivery;
    const mode: DeliveryMode = choice === 'robot' && robot !== null ? 'robot' : 'human';
    // The total of the chosen mode: the API checks the one we send against the same mode
    const total = mode === 'robot' ? cart.robotTotalMinor : cart.totalMinor;
    const deliveryFee = mode === 'robot' ? robot?.feeMinor : cart.delivery?.feeMinor;

    return frame(
        <>
            <div className="cart-head">
                <h1 className="cart-title">Your cart</h1>
                {restaurant && (
                    <Link to={`/restaurants/${restaurant.id}`} className="cart-from">
                        from <strong>{restaurant.name}</strong> →
                    </Link>
                )}
            </div>
            {error && <p className="cart-alert" role="alert">{error}</p>}

            <div className="cart-layout">
                {/* ---------- The items ---------- */}
                <section className="cart-card cart-items" aria-label="Items">
                    <ul>
                        {cart.items.map((line) => (
                            <li key={line.menuItemId} className={line.available ? undefined : 'is-unavailable'}>
                                <div className="cart-line-info">
                                    <span className="cart-line-name">{line.name}</span>
                                    <span className="cart-line-unit">
                                        {formatPrice(line.unitPriceMinor, line.currency)} each
                                        {!line.available && <em className="cart-line-gone"> · not available right now</em>}
                                    </span>
                                </div>
                                <div className="cart-stepper">
                                    <button
                                        type="button"
                                        aria-label={`One less ${line.name}`}
                                        disabled={busy || !restaurant}
                                        onClick={() => restaurant && setQuantity(line, restaurant.id, line.quantity - 1)}
                                    >
                                        −
                                    </button>
                                    <span className="cart-stepper-qty" aria-label={`${line.quantity} in cart`}>{line.quantity}</span>
                                    <button
                                        type="button"
                                        aria-label={`One more ${line.name}`}
                                        disabled={busy || !restaurant || !line.available || line.quantity >= MAX_QUANTITY}
                                        onClick={() => restaurant && setQuantity(line, restaurant.id, line.quantity + 1)}
                                    >
                                        +
                                    </button>
                                </div>
                                <span className="cart-line-total">{formatPrice(line.lineTotalMinor, line.currency)}</span>
                                <button
                                    type="button"
                                    className="cart-remove"
                                    aria-label={`Remove ${line.name}`}
                                    disabled={busy}
                                    onClick={() => void change(() => removeItem(line.menuItemId))}
                                >
                                    ✕
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button type="button" className="cart-clear" disabled={busy} onClick={() => void handleClear()}>
                        Empty the cart
                    </button>
                </section>

                {/* ---------- Address, delivery, totals, order ---------- */}
                <aside className="cart-card cart-summary" aria-label="Order summary">
                    <h2>Deliver to</h2>
                    {addresses === null ? (
                        <p className="cart-muted">Loading addresses...</p>
                    ) : addresses.length === 0 ? (
                        <p className="cart-muted">You have no saved addresses yet.</p>
                    ) : (
                        <select
                            className="cart-select"
                            aria-label="Delivery address"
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
                    )}
                    <Link to="/addresses" className="cart-manage">Manage addresses</Link>

                    {cart.delivery && robot !== null && (
                        <fieldset className="cart-modes" disabled={busy}>
                            <legend>How should it come? ({km(cart.delivery.distanceM)})</legend>
                            <label className={`cart-mode${mode === 'human' ? ' is-chosen' : ''}`}>
                                <input
                                    type="radio"
                                    name="deliveryMode"
                                    checked={mode === 'human'}
                                    onChange={() => setChoice('human')}
                                />
                                <span className="cart-mode-icon" aria-hidden="true">🛵</span>
                                <span className="cart-mode-text">
                                    <strong>Courier</strong>
                                    <span>about {minutes(cart.delivery.durationS)}</span>
                                </span>
                                <span className="cart-mode-fee">{formatPrice(cart.delivery.feeMinor, cart.currency)}</span>
                            </label>
                            <label className={`cart-mode${mode === 'robot' ? ' is-chosen' : ''}`}>
                                <input
                                    type="radio"
                                    name="deliveryMode"
                                    checked={mode === 'robot'}
                                    onChange={() => setChoice('robot')}
                                />
                                <span className="cart-mode-icon" aria-hidden="true">🤖</span>
                                <span className="cart-mode-text">
                                    <strong>{ROBOT_TEXT[robot.vehicle]}</strong>
                                    <span>about {minutes(robot.etaS)}</span>
                                </span>
                                <span className="cart-mode-fee">{formatPrice(robot.feeMinor, cart.currency)}</span>
                            </label>
                            {mode === 'robot' && (
                                <p className="cart-muted">The robot can't come up to your door: it waits on the street outside your address. Go out and meet it to take your order.</p>
                            )}
                        </fieldset>
                    )}

                    {cart.deliveryError && (
                        <p className="cart-alert" role="alert">
                            {DELIVERY_ERROR_TEXT[cart.deliveryError] ?? 'The delivery fee cannot be calculated.'}{' '}
                            {cart.deliveryError === 'ROUTING_UNAVAILABLE' && (
                                <button type="button" className="cart-retry" disabled={busy} onClick={() => void change(refresh)}>
                                    Try again
                                </button>
                            )}
                        </p>
                    )}

                    <dl className="cart-totals">
                        <div>
                            <dt>Subtotal</dt>
                            <dd>{formatPrice(cart.subtotalMinor, cart.currency)}</dd>
                        </div>
                        {cart.delivery && deliveryFee !== undefined && (
                            <div>
                                <dt>
                                    Delivery
                                    {robot === null && (
                                        <span className="cart-muted"> · {km(cart.delivery.distanceM)}, about {minutes(cart.delivery.durationS)}</span>
                                    )}
                                </dt>
                                <dd>{formatPrice(deliveryFee, cart.currency)}</dd>
                            </div>
                        )}
                        {total !== null && (
                            <div className="cart-total">
                                <dt>Total</dt>
                                <dd>{formatPrice(total, cart.currency)}</dd>
                            </div>
                        )}
                    </dl>

                    {blockers.length > 0 ? (
                        <div className="cart-blockers">
                            <strong>Before you can order</strong>
                            <ul>
                                {blockers.map((text) => (
                                    <li key={text}>{text}</li>
                                ))}
                            </ul>
                        </div>
                    ) : (
                        total !== null && (
                            <div className="cart-order">
                                <PlaceOrderButton totalMinor={total} deliveryMode={mode} currency={cart.currency} disabled={busy} />
                            </div>
                        )
                    )}
                </aside>
            </div>
        </>,
    );
}