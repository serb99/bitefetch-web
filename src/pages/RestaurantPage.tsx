import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getMenu, type MenuItem, type RestaurantMenu } from '../api/catalog';
import { ApiError } from '../api/http';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { formatPrice } from '../utils/formatPrice';
import './AddToCartButton.css';

const MAX_QUANTITY = 50;   // the API limit for one line

function messageFor(err: unknown): string {
    if (err instanceof ApiError && (err.code === 'RESTAURANT_NOT_FOUND' || err.code === 'VALIDATION_ERROR')) {
        return 'Restaurant not found';
    }
    return 'Could not load the menu, try again';
}

function addMessageFor(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'ITEM_UNAVAILABLE':
                return 'Not available right now';
            case 'MENU_ITEM_NOT_FOUND':
                return 'No longer on the menu';
            case 'RESTAURANT_NOT_FOUND':
                return 'This restaurant does not take orders';
        }
    }
    return 'Could not add it, try again';
}

function AddToCartButton({ item, restaurantId }: { item: MenuItem; restaurantId: string }) {
    const { cart, setItem, clear } = useCart();
    const [adding, setAdding] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Counts successful adds; each new value mounts a new "+1" bubble (see the key below).
    const [bumps, setBumps] = useState(0);

    // The API sets the quantity (it does not add to it), so "add one" means: what the cart has now + 1.
    const line = (cart?.restaurant?.id === restaurantId)
        ? cart.items.find((l) => l.menuItemId === item.id)
        : undefined;
    const inCart = line?.quantity ?? 0;

    // true when the item was added, false when the customer said no to emptying the other cart
    async function add(): Promise<boolean> {
        try {
            await setItem(item.id, restaurantId, inCart + 1);
            return true;
        } catch (err) {
            if (!(err instanceof ApiError && err.code === 'CART_OTHER_RESTAURANT')) {
                throw err;
            }
            const other = cart?.restaurant?.name ?? 'another restaurant';
            if (!window.confirm(`Your cart has items from ${other}. Empty it and start a new cart here?`)) {
                return false;
            }
            await clear();
            await setItem(item.id, restaurantId, 1);
            return true;
        }
    }

    async function handleAdd() {
        setAdding(true);
        setError(null);
        try {
            if (await add()) {
                setBumps((n) => n + 1);
            }
        } catch (err) {
            setError(addMessageFor(err));
        } finally {
            setAdding(false);
        }
    }

    // Not loaded yet: "0 + 1" could overwrite a quantity the cart already has.
    if (cart === null) {
        return null;
    }

    return (
        <span className="add-to-cart">
            <button
                type="button"
                className="add-btn"
                data-busy={adding || undefined}
                aria-label={`Add ${item.name} to cart`}
                onClick={() => void handleAdd()}
                disabled={adding || inCart >= MAX_QUANTITY}
            >
                <span className="add-btn-icon" aria-hidden="true">+</span>
                <span>{adding ? 'Adding...' : 'Add'}</span>
                {bumps > 0 && (
                    // key: a new number mounts a new bubble, which replays the float-up animation
                    <span key={bumps} className="add-btn-pop" aria-hidden="true">+1</span>
                )}
            </button>
            {inCart > 0 && <span className="add-btn-count">In cart: {inCart}</span>}
            {error && <span className="add-btn-error" role="alert">{error}</span>}
        </span>
    );
}

function RestaurantMenuView({ restaurantId }: { restaurantId: string }) {
    const { status, user } = useAuth();
    const [menu, setMenu] = useState<RestaurantMenu | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        getMenu(restaurantId)
            .then((data) => {
                if (!cancelled) setMenu(data);
            })
            .catch((err) => {
                if (!cancelled) setError(messageFor(err));
            });
        
        return () => {
            cancelled = true;
        }
    }, [restaurantId]);

    if (error) {
        return <p role="alert">{error}</p>;
    }
    if (!menu) {
        return <p>Loading menu...</p>;
    }

    const { restaurant, categories } = menu;
    const canOrder = user?.role === 'customer' && restaurant.orderable;

    return (
        <>
            <h1>{restaurant.name}</h1>
            <p>{restaurant.address}</p>
            {!restaurant.orderable && <p>This restaurant is closed right now.</p>}
            {status === 'anonymous' && restaurant.orderable && (
                <p><Link to="/login">Log in</Link> to order.</p>
            )}

            {categories.map((category) => (
                <section key={category.name}>
                    <ul>
                        {category.items.map((item) => (
                            <li key={item.id}>
                                <strong>{item.name}</strong> - {formatPrice(item.priceMinor, item.currency)}
                                {!item.available && ' (unavailable)'}
                                {canOrder && item.available && (
                                    <AddToCartButton item={item} restaurantId={restaurant.id} />
                                )}
                                {item.description && <div>{item.description}</div>}
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </>
    );
}

export default function RestaurantPage() {
    const { id } = useParams<{ id: string }>();

    if (!id) {
        return <p>Restaurant not found</p>;
    }

    return (
        <main>
            <Link to="/">← Back</Link>
            <RestaurantMenuView key={id} restaurantId={id} />
        </main>
    );
}