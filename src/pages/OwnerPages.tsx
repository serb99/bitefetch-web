import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '../api/http';
import {
    createMenuItem, getOwnerMenu, getOwnerRestaurant, setMenuItemAvailability, updateMenuItem, updateOwnerRestaurant,
    type OwnerMenuItem, type OwnerRestaurant,
} from '../api/owner';
import type { OpeningHours } from '../api/account';
import { RoleGate } from '../components/RoleGate';
import { OpeningHoursEditor } from '../components/OpeningHoursEditor';
import { hoursProblem } from '../utils/openingHours';
import { formatPrice } from '../utils/formatPrice';
import './OwnerMenuPage.css';
import './OwnerRestaurantPage.css';

// The owner's own restaurant (open / closed, pause, hours, details) and the menu (the owner API).

function errorText(err: unknown): string {
    if (err instanceof ApiError) {
        if (err.code === 'NO_RESTAURANT') return 'Your account has no restaurant yet (an admin approves it first).';
        if (err.code === 'BRAND_NOT_EDITABLE') return "This menu belongs to the chain: you can only switch dishes on or off for your restaurant.";
        if (err.code === 'VALIDATION_ERROR') {
            const details = (err.details as { field: string; message: string }[] | null) ?? [];
            return `Please check: ${details.map((d) => `${d.field} (${d.message})`).join(', ') || err.message}`;
        }
        return err.message;
    }
    return 'Could not reach the server, try again.';
}

function OwnerOnly({ children }: { children: React.ReactNode }) {
    return <RoleGate role="restaurant_owner">{children}</RoleGate>;
}

// ---------------------------------------------------------------- /owner/restaurant

function RestaurantSettings() {
    const [restaurant, setRestaurant] = useState<OwnerRestaurant | null>(null);
    const [hours, setHours] = useState<OpeningHours>({});
    const [phone, setPhone] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const apply = useCallback((r: OwnerRestaurant) => {
        setRestaurant(r);
        setHours(r.opening_hours ?? {});
        setPhone(r.phone ?? '');
    }, []);

    useEffect(() => {
        getOwnerRestaurant().then(apply).catch((err) => setError(errorText(err)));
    }, [apply]);

    async function save(changes: Parameters<typeof updateOwnerRestaurant>[0], done: string) {
        setBusy(true);
        setError(null);
        setMessage(null);
        try {
            apply(await updateOwnerRestaurant(changes));
            setMessage(done);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    }

    const page = (children: ReactNode) => (
        <main className="orest-page cartoon-page">
            <div className="orest-wrap">{children}</div>
        </main>
    );

    if (!restaurant) {
        return page(error ? <p className="orest-problem" role="alert">{error}</p> : <p className="orest-message">Loading your restaurant...</p>);
    }

    const pausedUntil = restaurant.paused_until && new Date(restaurant.paused_until) > new Date() ? new Date(restaurant.paused_until) : null;
    const state = !restaurant.is_open ? 'closed' : pausedUntil ? 'paused' : 'open';
    const STATE_TEXT = {
        open: { badge: 'Taking orders', icon: '🟢', hint: 'Customers can order within your opening hours.' },
        paused: {
            badge: `Paused until ${pausedUntil?.toLocaleTimeString('ro-RO', { timeStyle: 'short' })}`,
            icon: '⏸️',
            hint: 'No new orders until then. Orders already placed carry on as usual.',
        },
        closed: { badge: 'Closed', icon: '🔴', hint: 'No new orders, whatever the opening hours say. Open again when you are ready.' },
    }[state];

    return page(
        <>
            <header className={`orest-head orest-head--${state}`}>
                <div className="orest-head-text">
                    <h1>{restaurant.name}</h1>
                    {restaurant.address && <p className="orest-address"><span aria-hidden="true">📍</span> {restaurant.address}</p>}
                </div>
                <span className="orest-badge"><span aria-hidden="true">{STATE_TEXT.icon}</span> {STATE_TEXT.badge}</span>
            </header>

            {message && <p className="orest-saved" role="status">✓ {message}</p>}
            {error && <p className="orest-problem" role="alert">{error}</p>}

            <div className="orest-grid">
                <div className="orest-col">
                    <section className={`orest-card orest-orders orest-orders--${state}`} aria-labelledby="orest-orders-title">
                        <h2 id="orest-orders-title">Taking orders</h2>
                        <p className="orest-hint">{STATE_TEXT.hint}</p>
                        <div className="orest-buttons">
                            <button
                                type="button"
                                className={`orest-btn ${restaurant.is_open ? 'orest-btn--close' : 'orest-btn--open'}`}
                                disabled={busy}
                                onClick={() => void save({ isOpen: !restaurant.is_open }, restaurant.is_open ? 'Closed: no new orders.' : 'Open again.')}
                            >
                                {restaurant.is_open ? '🔒 Close the restaurant' : '🔓 Open the restaurant'}
                            </button>
                            {restaurant.is_open && !pausedUntil && (
                                <button
                                    type="button"
                                    className="orest-btn orest-btn--pause"
                                    disabled={busy}
                                    onClick={() => void save({ pausedUntil: new Date(Date.now() + 30 * 60_000).toISOString() }, 'Paused for 30 minutes.')}
                                >
                                    ⏸️ Pause 30 minutes <small>(too busy)</small>
                                </button>
                            )}
                            {pausedUntil && (
                                <button type="button" className="orest-btn orest-btn--open" disabled={busy} onClick={() => void save({ pausedUntil: null }, 'Pause ended.')}>
                                    ▶️ End the pause
                                </button>
                            )}
                        </div>
                    </section>

                    <section className="orest-card" aria-labelledby="orest-details-title">
                        <h2 id="orest-details-title">Details</h2>
                        <form className="orest-phone" onSubmit={(e) => { e.preventDefault(); void save({ phone }, 'Phone saved.'); }}>
                            <label className="orest-field">
                                Phone
                                <input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+40 7xx xxx xxx" />
                            </label>
                            <button type="submit" className="orest-btn orest-btn--save" disabled={busy}>Save</button>
                        </form>
                    </section>
                </div>

                <section className="orest-card orest-hours" aria-labelledby="orest-hours-title">
                    <h2 id="orest-hours-title">Opening hours</h2>
                    <p className="orest-hint">Tick the days you open. Times are local (Bucharest).</p>
                    <OpeningHoursEditor value={hours} onChange={setHours} disabled={busy} />
                    <button
                        type="button"
                        className="orest-btn orest-btn--save orest-save-hours"
                        disabled={busy}
                        onClick={() => {
                            const problem = hoursProblem(hours);
                            if (problem) setError(problem);
                            else void save({ openingHours: hours }, 'Opening hours saved.');
                        }}
                    >
                        Save the hours
                    </button>
                </section>
            </div>
        </>,
    );
}

export function OwnerRestaurantPage() {
    return <OwnerOnly><RestaurantSettings /></OwnerOnly>;
}

// ---------------------------------------------------------------- /owner/menu

function MenuEditor() {
    const [menu, setMenu] = useState<{ editable: boolean; items: OwnerMenuItem[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [draft, setDraft] = useState({ name: '', price: '', category: '', description: '' });

    const load = useCallback(() => {
        getOwnerMenu().then(setMenu).catch((err) => setError(errorText(err)));
    }, []);
    useEffect(load, [load]);

    async function run(id: string, action: () => Promise<unknown>) {
        setBusyId(id);
        setError(null);
        try {
            await action();
            load();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusyId(null);
        }
    }

    function addItem(e: FormEvent) {
        e.preventDefault();
        const priceMinor = Math.round(Number(draft.price.replace(',', '.')) * 100);
        if (!Number.isFinite(priceMinor) || priceMinor < 0) return setError('The price must be a number, e.g. 24.50');
        void run('new', async () => {
            await createMenuItem({
                name: draft.name.trim(),
                priceMinor,
                ...(draft.category.trim() ? { category: draft.category.trim() } : {}),
                ...(draft.description.trim() ? { description: draft.description.trim() } : {}),
            });
            setDraft({ name: '', price: '', category: '', description: '' });
        });
    }

    const page = (children: ReactNode) => (
        <main className="omenu-page cartoon-page">
            <div className="omenu-wrap">{children}</div>
        </main>
    );

    if (!menu) {
        return page(error ? <p className="omenu-problem" role="alert">{error}</p> : <p className="omenu-message">Loading the menu...</p>);
    }

    const groups = groupByCategory(menu.items);
    const soldOut = menu.items.filter((i) => i.is_active && !i.available).length;
    const removed = menu.items.filter((i) => !i.is_active).length;
    const categories = groups.filter((g) => g.category !== null).map((g) => g.name);

    return page(
        <>
            <div className="omenu-top">
                <div>
                    <h1>Your menu</h1>
                    <p className="omenu-subtitle">Sold out for today? Flip the switch. Customers see it at once.</p>
                </div>
                <ul className="omenu-stats" aria-label="Menu summary">
                    <li>🍽️ {menu.items.length - removed} on the menu</li>
                    {soldOut > 0 && <li className="is-soldout">🚫 {soldOut} sold out today</li>}
                    {removed > 0 && <li className="is-removed">🗄️ {removed} removed</li>}
                </ul>
            </div>

            {!menu.editable && (
                <p className="omenu-chain">
                    🔗 This menu belongs to the chain. You can switch dishes on or off for your restaurant.
                </p>
            )}
            {error && <p className="omenu-problem" role="alert">{error}</p>}

            {menu.items.length === 0 && (
                <p className="omenu-empty">
                    <span aria-hidden="true">🧑‍🍳</span>
                    No dishes yet. {menu.editable && 'Add the first one below.'}
                </p>
            )}

            {groups.map((group) => (
                <section key={group.name} className="omenu-section" aria-label={group.name}>
                    <h2>{group.name}</h2>
                    <ul className="omenu-list">
                        {group.items.map((item) => {
                            const busy = busyId === item.id;
                            return (
                                <li
                                    key={item.id}
                                    className={`omenu-item${!item.is_active ? ' is-removed' : !item.available ? ' is-soldout' : ''}`}
                                >
                                    <span className="omenu-plate" aria-hidden="true">
                                        {item.image_url ? <img src={item.image_url} alt="" /> : '🍽️'}
                                    </span>
                                    <div className="omenu-text">
                                        <span className="omenu-name">
                                            {item.name}
                                            {!item.is_active && <span className="omenu-tag">Removed</span>}
                                        </span>
                                        {item.description && <span className="omenu-desc">{item.description}</span>}
                                    </div>
                                    <span className="omenu-price">{formatPrice(item.price_minor, item.currency)}</span>
                                    <div className="omenu-controls">
                                        {/* a checkbox drawn as a switch; removed dishes cannot be switched on */}
                                        <label className="omenu-switch">
                                            <input
                                                type="checkbox"
                                                role="switch"
                                                aria-label={`${item.name} available today`}
                                                checked={item.available}
                                                disabled={busy || !item.is_active}
                                                onChange={(e) => void run(item.id, () => setMenuItemAvailability(item.id, e.target.checked))}
                                            />
                                            <span className="omenu-track" aria-hidden="true"><span className="omenu-knob" /></span>
                                            <span className="omenu-switch-text">{item.available ? 'Available' : 'Sold out'}</span>
                                        </label>
                                        {menu.editable && (
                                            <button
                                                type="button"
                                                className={`omenu-btn ${item.is_active ? 'omenu-btn--remove' : 'omenu-btn--back'}`}
                                                disabled={busy}
                                                onClick={() => void run(item.id, () => updateMenuItem(item.id, { isActive: !item.is_active }))}
                                            >
                                                {item.is_active ? 'Remove' : '↩ Put back'}
                                            </button>
                                        )}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}

            {menu.editable && (
                <form onSubmit={addItem} className="omenu-add">
                    <h2>➕ Add a dish</h2>
                    <div className="omenu-fields">
                        <label className="omenu-field omenu-field--name">
                            Name
                            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required maxLength={200} placeholder="Pizza Margherita" />
                        </label>
                        <label className="omenu-field">
                            Price (EUR)
                            <input inputMode="decimal" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} required placeholder="24.50" />
                        </label>
                        <label className="omenu-field">
                            Category
                            <input
                                value={draft.category}
                                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                                maxLength={100}
                                placeholder="Pizza"
                            />
                        </label>
                        {/* The categories already on the menu as chips (a <datalist> popup is drawn by the browser and
                            cannot be styled), so a new dish lands in the same section; typing a new one still works */}
                        {categories.length > 0 && (
                            <div className="omenu-cats" role="group" aria-label="Existing categories">
                                <span className="omenu-cats-label">Same as:</span>
                                {categories.map((name) => {
                                    const picked = draft.category.trim().toLowerCase() === name.toLowerCase();
                                    return (
                                        <button
                                            key={name}
                                            type="button"
                                            className={`omenu-cat${picked ? ' is-picked' : ''}`}
                                            aria-pressed={picked}
                                            onClick={() => setDraft({ ...draft, category: picked ? '' : name })}
                                        >
                                            {picked && <span aria-hidden="true">✓ </span>}{name}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <label className="omenu-field omenu-field--wide">
                            Description <small>(optional)</small>
                            <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} maxLength={2000} placeholder="Tomato, mozzarella, basil" />
                        </label>
                    </div>
                    <button type="submit" className="omenu-submit" disabled={busyId === 'new'}>
                        {busyId === 'new' ? 'Adding...' : 'Add dish'}
                    </button>
                </form>
            )}
        </>,
    );
}

// Sections in the order the API lists the dishes (sort_order); dishes without a category go last
function groupByCategory(items: OwnerMenuItem[]): { name: string; category: string | null; items: OwnerMenuItem[] }[] {
    const groups = new Map<string | null, OwnerMenuItem[]>();
    for (const item of items) {
        const key = item.category?.trim() || null;
        const list = groups.get(key);
        if (list) list.push(item);
        else groups.set(key, [item]);
    }
    const named = [...groups].filter(([key]) => key !== null).map(([key, list]) => ({ name: key!, category: key, items: list }));
    const other = groups.get(null);
    return other ? [...named, { name: named.length > 0 ? 'Other dishes' : 'Dishes', category: null, items: other }] : named;
}

export function OwnerMenuPage() {
    return <OwnerOnly><MenuEditor /></OwnerOnly>;
}
