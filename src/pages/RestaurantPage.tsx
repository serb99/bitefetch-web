import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { getMenu, type MenuItem, type RestaurantMenu } from '../api/catalog';
import { ApiError } from '../api/http';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { formatPrice } from '../utils/formatPrice';
import './AddToCartButton.css';
import './RestaurantPage.css';
import { useConfirm } from '../confirm/useConfirm';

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
    const confirm = useConfirm();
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
            const sure = await confirm({
                title: 'Start a new cart?',
                message: `Your cart has items from ${other}. A cart holds one restaurant, so it is emptied first.`,
                confirmLabel: 'Start a new cart',
                cancelLabel: 'Keep my cart',
                icon: '🛒',
            });
            if (!sure) return false;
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
    const location = useLocation();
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
        return <p className="menu-message" role="alert">{error}</p>;
    }
    if (!menu) {
        return <p className="menu-message">Loading menu...</p>;
    }

    const { restaurant, categories } = menu;
    const canOrder = user?.role === 'customer' && restaurant.orderable;
    // A visitor could order here after logging in: every available dish becomes a button to the login page
    const loginToOrder = status === 'anonymous' && restaurant.orderable;
    const loginState = { from: location.pathname };

    return (
        <>
            <header className="menu-hero">
                <h1>{restaurant.name}</h1>
                {restaurant.address && <p className="menu-address">📍 {restaurant.address}</p>}
                <div className="menu-status-row">
                    <span className={`menu-status ${restaurant.orderable ? 'is-open' : 'is-closed'}`}>
                        {restaurant.orderable ? 'Open now' : 'Closed right now'}
                    </span>
                </div>
                {/* a visitor sees what to do next; after logging in the login page brings them back here */}
                {loginToOrder && (
                    <div className="menu-login">
                        <Link to="/login" state={loginState} className="menu-login-btn">
                            Log in to order
                        </Link>
                    </div>
                )}
            </header>

            {/* jump to a section: handy on a phone with a long menu (plain anchors, the browser scrolls) */}
            {categories.length > 1 && (
                <nav className="menu-categories" aria-label="Menu sections">
                    {categories.map((category, i) => (
                        <a key={category.name} href={`#menu-section-${i}`}>{category.name}</a>
                    ))}
                </nav>
            )}

            {categories.map((category, i) => (
                <section key={category.name} id={`menu-section-${i}`} className="menu-section">
                    <h2>{category.name}</h2>
                    <ul className="menu-items">
                        {category.items.map((item) => {
                            const content = (
                                <>
                                    {/* generic images from public/menu-images (OSM import) or an owner's https URL; decorative */}
                                    <span className="menu-item-plate" aria-hidden="true">
                                        {item.imageUrl && <img src={item.imageUrl} alt="" width={64} height={64} loading="lazy" />}
                                    </span>
                                    <div className="menu-item-body">
                                        <div className="menu-item-top">
                                            <h3>{item.name}</h3>
                                            <span className="menu-item-price">{formatPrice(item.priceMinor, item.currency)}</span>
                                        </div>
                                        {item.description && <p className="menu-item-desc">{item.description}</p>}
                                        <div className="menu-item-actions">
                                            {!item.available && <span className="menu-item-soldout">Sold out</span>}
                                            {canOrder && item.available && (
                                                <AddToCartButton item={item} restaurantId={restaurant.id} />
                                            )}
                                            {loginToOrder && item.available && (
                                                <span className="menu-item-login" aria-hidden="true">+ Log in to add</span>
                                            )}
                                        </div>
                                    </div>
                                </>
                            );
                            return (
                                <li key={item.id}>
                                    {loginToOrder && item.available ? (
                                        // a visitor: the whole card is one big button to the login page (and back here after)
                                        <Link
                                            to="/login"
                                            state={loginState}
                                            className="menu-item menu-item-link"
                                            aria-label={`${item.name}, ${formatPrice(item.priceMinor, item.currency)}: log in to order`}
                                        >
                                            {content}
                                        </Link>
                                    ) : (
                                        <div className={`menu-item${item.available ? '' : ' is-unavailable'}`}>{content}</div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </>
    );
}

export default function RestaurantPage() {
    const { id } = useParams<{ id: string }>();

    return (
        <main className="menu-page cartoon-page">
            <div className="menu-wrap">
                <Link to="/" className="menu-back">← All restaurants</Link>
                {id ? <RestaurantMenuView key={id} restaurantId={id} /> : <p className="menu-message">Restaurant not found</p>}
            </div>
        </main>
    );
}