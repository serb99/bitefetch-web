import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { useCart } from '../cart/useCart';
import { ApiError } from '../api/http';
import type { OsmPlace } from '../api/catalog';
import { listAddresses, createAddress, setDefaultAddress, deleteAddress, type Address } from '../api/addresses';
import { AddressSearch } from '../components/AddressSearch';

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
         <form onSubmit={handleSubmit}>
            <p>Found: {place.displayName}</p>
            <label>
                Label (optional)
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work" maxLength={50} />
            </label>
            <label>
                Street and number
                <input value={street} onChange={(e) => setStreet(e.target.value)} maxLength={300} required />
            </label>
            <label>
                Apartment, floor, intercom (optional)
                <input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={300} />
            </label>
            <label>
                City
                <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={100} required />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save address'}
            </button>
            <button type="button" onClick={onCancel} disabled={saving}>
                Choose another
            </button>
         </form>
    )
}

export default function AddressesPage() {
    const { status, user } = useAuth();
    const { refresh: refreshCart } = useCart();
    const userId = user?.role === 'customer' ? user.id : null;

    const [addresses, setAddresses] = useState<Address[] | null>(null);
    const [picked, setPicked] = useState<OsmPlace | null>(null);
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

    function handleDelete(address: Address) {
        if (!window.confirm(`Delete "${address.label ?? address.street}"?`)) return;
        void change(async () => {
            await deleteAddress(address.id);
            // if the cart used this address, the database set it to null: show that in the cart too
            refreshCart().catch(() => {});
        });
    }

    if (status === 'loading') {
        return <main><p>Loading...</p></main>;
    }
    if (status === 'anonymous') {
        return <main><p><Link to="/login">Log in</Link> to manage your addresses.</p></main>;
    }
    if (userId === null) {
        return <main><p>Only customers have delivery addresses.</p></main>;
    }

    const full = addresses !== null && addresses.length >= MAX_ADDRESSES;

    return (
         <main>
            <h1>My addresses</h1>
            {error && <p role="alert">{error}</p>}
            {addresses === null && !error && <p>Loading...</p>}
            {addresses?.length === 0 && <p>No saved addresses yet. Search for one below.</p>}
            {addresses && addresses.length > 0 && (
                <ul>
                    {addresses.map((a) => (
                        <li key={a.id}>
                            <strong>{a.label ?? a.street}</strong>
                            {a.isDefault && ' (default)'}
                            <div>
                                {a.street}
                                {a.details && `, ${a.details}`}, {a.city}
                            </div>
                            {!a.isDefault && (
                                <button type="button" disabled={busy} onClick={() => void change(() => setDefaultAddress(a.id))}>
                                    Make default
                                </button>
                            )}
                            <button type="button" disabled={busy} onClick={() => handleDelete(a)}>
                                Delete
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <h2>Add an address</h2>
            {full ? (
                <p>You have {MAX_ADDRESSES} addresses, the maximum. Delete one to add another.</p>
            ) : picked ? (
                <NewAddressForm key={picked.osmId} place={picked} onSaved={handleSaved} onCancel={() => setPicked(null)} />
            ) : (
                <AddressSearch onPick={setPicked} />
            )}
        </main>
    );
}