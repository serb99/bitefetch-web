import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import type { OsmPlace } from '../api/catalog';
import { UseMyLocation } from '../components/UseMyLocation';
import { listAddresses, createAddress, setDefaultAddress, deleteAddress, type Address } from '../api/addresses';
import { AddressSearch } from '../components/AddressSearch';
import { useConfirm } from '../confirm/useConfirm';
import './AddressesPage.css';

const MAX_ADDRESSES = 10;   // the API enforces it too (ADDRESS_LIMIT); this only hides the form early

function messageFor(err: unknown): string {
    if (err instanceof ApiError) {
        switch (err.code) {
            case 'ADDRESS_LIMIT':
                return `You can save at most ${MAX_ADDRESSES} addresses. Delete one first.`;
            case 'ADDRESS_NOT_FOUND':
                return 'That address no longer exists.';
            case 'VALIDATION_ERROR':
                return 'Check the fields and try again.';
        }
    }
    return 'Something went wrong, try again';
}

// The search gives one line, "Strada Memorandumului 28, Cluj-Napoca", but the API wants street and city apart.
// Split at the last comma; the user can correct both fields before saving.
function splitAddress(place: OsmPlace): { street: string; city: string } {
    const text = place.address ?? '';
    const comma = text.lastIndexOf(', ');
     if (comma === -1) {
        return { street: text, city: '' };
    }
    return { street: text.slice(0, comma), city: text.slice(comma + 2) };
}

interface NewAddressFormProps {
    place: OsmPlace;
    onSaved: () => Promise<void>;
    onCancel: () => void;
}

function NewAddressForm( { place, onSaved, onCancel }: NewAddressFormProps) {
    const initial = splitAddress(place);
    const [label, setLabel] = useState('');
    const [street, setStreet] = useState(initial.street);
    const [details, setDetails] = useState('');
    const [city, setCity] = useState(initial.city);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!street.trim() || !city.trim()) {
            setError('Street and city are required');
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await createAddress({
                label: label.trim() || null,      // empty text → null (the API rejects "")
                street: street.trim(),
                details: details.trim() || null,
                city: city.trim(),
                lat: place.lat,                   // the point always comes from the search
                lng: place.lng,
            });
            await onSaved();
        } catch (err) {
            setError(messageFor(err));
        } finally {
            setSaving(false);
        }
    }

    return (
         <form onSubmit={handleSubmit} className="addr-form">
            <p className="addr-found"><span aria-hidden="true">✓</span> Found: {place.displayName}</p>
            <p className="addr-form-hint">Check the street and city, then add what the courier needs to find your door.</p>
            <div className="addr-fields">
                <label className="addr-field">
                    Label <small>(optional)</small>
                    <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work" maxLength={50} />
                </label>
                <label className="addr-field addr-field--wide">
                    Street and number
                    <input value={street} onChange={(e) => setStreet(e.target.value)} autoComplete="address-line1" maxLength={300} required />
                </label>
                <label className="addr-field addr-field--wide">
                    Apartment, floor, intercom <small>(optional)</small>
                    <input value={details} onChange={(e) => setDetails(e.target.value)} autoComplete="address-line2" maxLength={300} placeholder="Ap. 12, floor 3, intercom 12" />
                </label>
                <label className="addr-field">
                    City
                    <input value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" maxLength={100} required />
                </label>
            </div>
            {error && <p className="addr-problem" role="alert">{error}</p>}
            <div className="addr-form-buttons">
                <button type="submit" className="addr-btn addr-btn--red" disabled={saving}>
                    {saving ? 'Saving...' : 'Save address'}
                </button>
                <button type="button" className="addr-btn addr-btn--ghost" onClick={onCancel} disabled={saving}>
                    Choose another
                </button>
            </div>
         </form>
    )
}

export default function AddressesPage() {
    const { status, user } = useAuth();
    const { refresh: refreshCart } = useCart();
    const confirm = useConfirm();
    const userId = user?.role === 'customer' ? user.id : null;

    const [addresses, setAddresses] = useState<Address[] | null>(null);
    const [picked, setPicked] = useState<OsmPlace | null>(null);
    const [locationNote, setLocationNote] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (userId === null) return;
        let cancelled = false;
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
    }, [userId]);

    async function reload() {
        setAddresses(await listAddresses());
    }

    // Every change: call the API, then load the list again, because the server decides which one is the default.
    async function change(action: () => Promise<unknown>) {
        setBusy(true);
        setError(null);
        try {
            await action();
        } catch (err) {
            setError(messageFor(err));
            setBusy(false);
            return;
        }
        // the change is done; a failure from here on must not say "try again"
        try {
            await reload();
        } catch {
            setError('Saved, but the list could not be loaded. Refresh the page.');
        } finally {
            setBusy(false);
        }
    }

    async function handleSaved() {
        setPicked(null);
        // the form is gone already, so a reload error is shown here, by the page
        try {
            await reload();
        } catch {
            setError('Address saved, but the list could not be loaded. Refresh the page.');
        }
    }

    async function handleDelete(address: Address) {
        const sure = await confirm({
            title: `Delete "${address.label ?? address.street}"?`,
            message: 'You can always add it again later.',
            confirmLabel: 'Delete',
            tone: 'danger',
            icon: '📍',
        });
        if (!sure) return;
        void change(async () => {
            await deleteAddress(address.id);
            // if the cart used this address, the database set it to null: show that in the cart too
            refreshCart().catch(() => {});
        });
    }

    const frame = (children: ReactNode) => (
        <main className="addr-page cartoon-page"><div className="addr-note">{children}</div></main>
    );
    if (status === 'loading') {
        return frame(<p>Loading...</p>);
    }
    if (status === 'anonymous') {
        return frame(
            <>
                <p>Log in to manage your addresses.</p>
                <Link to="/login" state={{ from: '/addresses' }} className="addr-btn addr-btn--red">Log in</Link>
            </>,
        );
    }
    if (userId === null) {
        return frame(<p>Only customers have delivery addresses.</p>);
    }

    const full = addresses !== null && addresses.length >= MAX_ADDRESSES;

    return (
         <main className="addr-page cartoon-page">
            <div className="addr-wrap">
                <div className="addr-top">
                    <div>
                        <h1>My addresses</h1>
                        <p className="addr-subtitle">Where should we bring your food?</p>
                    </div>
                    {addresses && addresses.length > 0 && (
                        <span className="addr-count">{addresses.length} / {MAX_ADDRESSES} saved</span>
                    )}
                </div>
                {error && <p className="addr-problem" role="alert">{error}</p>}
                {addresses === null && !error && <p className="addr-message">Loading...</p>}
                {addresses?.length === 0 && (
                    <p className="addr-empty">
                        <span aria-hidden="true">🏠</span>
                        No saved addresses yet. Add your first one below.
                    </p>
                )}
                {addresses && addresses.length > 0 && (
                    <ul className="addr-list">
                        {addresses.map((a) => (
                            <li key={a.id} className={`addr-card${a.isDefault ? ' is-default' : ''}`}>
                                <span className="addr-pin" aria-hidden="true">{a.isDefault ? '⭐' : '📍'}</span>
                                <div className="addr-text">
                                    <span className="addr-name">
                                        {a.label ?? a.street}
                                        {a.isDefault && <span className="addr-default">Default</span>}
                                    </span>
                                    <span className="addr-line">
                                        {a.street}
                                        {a.details && `, ${a.details}`}, {a.city}
                                    </span>
                                </div>
                                <div className="addr-actions">
                                    {!a.isDefault && (
                                        <button type="button" className="addr-btn addr-btn--small" disabled={busy} onClick={() => void change(() => setDefaultAddress(a.id))}>
                                            ⭐ Make default
                                        </button>
                                    )}
                                    <button type="button" className="addr-btn addr-btn--small addr-btn--delete" disabled={busy} onClick={() => void handleDelete(a)}>
                                        Delete
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}

                <section className="addr-add" aria-labelledby="addr-add-title">
                    <h2 id="addr-add-title">➕ Add an address</h2>
                    {full ? (
                        <p className="addr-full">You have {MAX_ADDRESSES} addresses, the maximum. Delete one to add another.</p>
                    ) : picked ? (
                        <>
                            {locationNote && <p className="addr-location-note">{locationNote}</p>}
                            <NewAddressForm key={picked.osmId} place={picked} onSaved={handleSaved} onCancel={() => setPicked(null)} />
                        </>
                    ) : (
                        <>
                            {/* Future idea #3: the street address at the browser's position fills the form; the customer
                                checks it and adds the details before saving (never saved without confirming) */}
                            <div className="addr-locate">
                                <UseMyLocation lookupAddress onPlace={(p, note) => { setPicked(p); setLocationNote(note); }} />
                            </div>
                            <p className="addr-or"><span>or type it in</span></p>
                            <div className="addr-search">
                                <AddressSearch onPick={(p) => { setPicked(p); setLocationNote(null); }} />
                            </div>
                        </>
                    )}
                </section>
            </div>
        </main>
    );
}