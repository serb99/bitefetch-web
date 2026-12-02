import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/http';
import { signupCourier, signupCustomer, signupOwner, resendActivation, type OpeningHours } from '../api/account';
import { searchRestaurants, type OsmPlace } from '../api/catalog';
import { AddressSearch } from '../components/AddressSearch';
import { OpeningHoursEditor } from '../components/OpeningHoursEditor';
import { DEFAULT_HOURS, hoursProblem } from '../utils/openingHours';
import { Logo } from '../components/Logo';
import './SignupPage.css';

// /signup: a customer, a restaurant owner or a courier. Owners and couriers then wait for an admin;
// everyone first confirms the email. In dev the activation link is printed in the API's console.

type Kind = 'customer' | 'restaurant_owner' | 'courier';

function signupError(err: unknown): string {
    if (err instanceof ApiError) {
        if (err.code === 'EMAIL_TAKEN') return 'An account with this email already exists. Log in, or reset the password.';
        if (err.code === 'RESTAURANT_ALREADY_CLAIMED') return 'Another owner has already applied for this restaurant.';
        if (err.code === 'RATE_LIMITED') return 'Too many sign-ups from this network. Try again later.';
        if (err.code === 'VALIDATION_ERROR') {
            const details = (err.details as { field: string; message: string }[] | null) ?? [];
            return `Please check: ${details.map((d) => `${d.field || 'form'} (${d.message})`).join(', ') || err.message}`;
        }
        if (err.code === 'OSM_UNAVAILABLE') return 'The map service is not available right now. Try again in a moment.';
        return err.message;
    }
    return 'Could not reach the server, try again.';
}

// Owner: find the restaurant on OpenStreetMap, or type it in (with its location from the address search)
function RestaurantPicker({ osm, onOsm, manual, onManual }: {
    osm: OsmPlace | null; onOsm: (p: OsmPlace | null) => void;
    manual: { name: string; place: OsmPlace | null }; onManual: (m: { name: string; place: OsmPlace | null }) => void;
}) {
    const [q, setQ] = useState('');
    const [results, setResults] = useState<OsmPlace[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<'osm' | 'manual'>('osm');

    async function search(e: FormEvent) {
        e.preventDefault();
        setError(null);
        try {
            setResults(await searchRestaurants(q));
        } catch (err) {
            setError(signupError(err));
        }
    }

    return (
        <fieldset className="signup-section signup-restaurant">
            <legend>Your restaurant</legend>
            {/* a two-way switch: real radios, styled as one segmented pill */}
            <div className="signup-switch" role="radiogroup" aria-label="How to add your restaurant">
                <label className={mode === 'osm' ? 'is-on' : undefined}>
                    <input type="radio" name="restaurant-mode" checked={mode === 'osm'} onChange={() => { setMode('osm'); onManual({ name: '', place: null }); }} />
                    🗺️ Find it on the map
                </label>
                <label className={mode === 'manual' ? 'is-on' : undefined}>
                    <input type="radio" name="restaurant-mode" checked={mode === 'manual'} onChange={() => { setMode('manual'); onOsm(null); }} />
                    ✍️ Type it in
                </label>
            </div>
            {mode === 'osm' ? (
                <div>
                    {osm ? (
                        <p className="signup-chosen">
                            <span>
                                <strong>{osm.name ?? osm.displayName}</strong>
                                <span className="signup-muted">{osm.address ?? osm.displayName}</span>
                            </span>
                            <button type="button" className="signup-change" onClick={() => onOsm(null)}>Change</button>
                        </p>
                    ) : (
                        <form onSubmit={search} className="signup-search">
                            <div className="signup-search-row">
                                <input aria-label="Restaurant name and city" placeholder="e.g. Casa Ardeleana Cluj" value={q} minLength={3} onChange={(e) => setQ(e.target.value)} />
                                <button type="submit">Search</button>
                            </div>
                            {error && <p className="signup-alert" role="alert">{error}</p>}
                            {results && results.length === 0 && <p className="signup-muted">Nothing found. Try another spelling, or type it in.</p>}
                            {results && results.length > 0 && (
                                <ul className="signup-results">
                                    {results.map((r) => (
                                        <li key={r.osmId}>
                                            <button type="button" onClick={() => onOsm(r)}>
                                                <strong>{r.name ?? r.displayName}</strong>
                                                {r.address && <span className="signup-muted">{r.address}</span>}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </form>
                    )}
                </div>
            ) : (
                <div className="signup-manual">
                    <label className="signup-field">
                        Restaurant name
                        <input value={manual.name} onChange={(e) => onManual({ ...manual, name: e.target.value })} />
                    </label>
                    {manual.place ? (
                        <p className="signup-chosen">
                            <span>
                                <strong>Address</strong>
                                <span className="signup-muted">{manual.place.displayName}</span>
                            </span>
                            <button type="button" className="signup-change" onClick={() => onManual({ ...manual, place: null })}>Change</button>
                        </p>
                    ) : (
                        <AddressSearch onPick={(p) => onManual({ ...manual, place: p })} />
                    )}
                </div>
            )}
        </fieldset>
    );
}

const KINDS: { kind: Kind; icon: string; title: string; text: string }[] = [
    { kind: 'customer', icon: '🍟', title: 'Order food', text: 'Browse menus and get food delivered.' },
    { kind: 'restaurant_owner', icon: '🍳', title: 'Sell from my restaurant', text: 'Get orders from customers nearby.' },
    { kind: 'courier', icon: '🛵', title: 'Deliver as a courier', text: 'Pick up orders and bring them to customers.' },
];

const VEHICLES: { value: 'bike' | 'scooter' | 'car'; icon: string; label: string }[] = [
    { value: 'bike', icon: '🚲', label: 'Bike' },
    { value: 'scooter', icon: '🛵', label: 'Scooter' },
    { value: 'car', icon: '🚗', label: 'Car' },
];

export default function SignupPage() {
    const [kind, setKind] = useState<Kind>('customer');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');
    const [vehicle, setVehicle] = useState<'bike' | 'scooter' | 'car'>('bike');
    const [hours, setHours] = useState<OpeningHours>(DEFAULT_HOURS);
    const [osm, setOsm] = useState<OsmPlace | null>(null);
    const [manual, setManual] = useState<{ name: string; place: OsmPlace | null }>({ name: '', place: null });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [doneFor, setDoneFor] = useState<string | null>(null);
    const [resent, setResent] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [mascotRunning, setMascotRunning] = useState(false);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        const base = { email, password, fullName, ...(phone ? { phone } : {}) };
        try {
            if (kind === 'restaurant_owner') {
                const problem = hoursProblem(hours);
                if (problem) return setError(problem);
                if (!osm && !(manual.name.trim() && manual.place)) return setError('Choose your restaurant on the map, or type its name and address.');
            }
            setBusy(true);
            if (kind === 'customer') await signupCustomer(base);
            if (kind === 'courier') await signupCourier({ ...base, phone, vehicleType: vehicle });
            if (kind === 'restaurant_owner') {
                await signupOwner({
                    ...base,
                    openingHours: hours,
                    ...(osm
                        ? { osmId: osm.osmId }
                        : { manualRestaurant: { name: manual.name.trim(), address: manual.place!.displayName.slice(0, 300), lat: manual.place!.lat, lng: manual.place!.lng } }),
                });
            }
            setDoneFor(email);
        } catch (err) {
            setError(signupError(err));
        } finally {
            setBusy(false);
        }
    }

    // The mascot on top of the card: the same as the login page
    const mascot = (
        <div
            className="signup-mascot"
            aria-hidden="true"
            onMouseEnter={() => setMascotRunning(true)}
            onMouseLeave={() => setMascotRunning(false)}
        >
            <Logo size={72} running={mascotRunning} />
        </div>
    );

    if (doneFor) {
        return (
            <main className="signup-page cartoon-page">
                <div className="signup-card signup-done">
                    {mascot}
                    <h1><span aria-hidden="true">📬</span> Check your email</h1>
                    <p>We sent an activation link to <strong>{doneFor}</strong>. Open it to confirm your address.</p>
                    {kind !== 'customer' && (
                        <p className="signup-info">After that, an admin reviews your application. You can log in once it is approved.</p>
                    )}
                    <p className="signup-muted">Development: the link is printed in the API's console.</p>
                    <div className="signup-done-actions">
                        <button type="button" className="signup-ghost" disabled={resent} onClick={() => void resendActivation(doneFor).then(() => setResent(true)).catch(() => {})}>
                            {resent ? 'Sent again' : 'Send the link again'}
                        </button>
                        <Link to="/login" className="signup-submit">Go to log in</Link>
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="signup-page cartoon-page">
            <div className="signup-card">
                {mascot}
                <h1>Join BiteFetch</h1>
                <p className="signup-subtitle">Order, cook or deliver: pick your side.</p>

                {/* the account type: three tiles (real radios inside, visually hidden) */}
                <fieldset className="signup-kinds">
                    <legend className="signup-sr">I want to</legend>
                    {KINDS.map((k) => (
                        <label key={k.kind} className={`signup-kind${kind === k.kind ? ' is-chosen' : ''}`}>
                            <input type="radio" name="kind" checked={kind === k.kind} onChange={() => setKind(k.kind)} />
                            <span className="signup-kind-icon" aria-hidden="true">{k.icon}</span>
                            <strong>{k.title}</strong>
                            <span className="signup-kind-text">{k.text}</span>
                        </label>
                    ))}
                </fieldset>
                {kind !== 'customer' && (
                    <p className="signup-info">An admin reviews your application after you confirm your email.</p>
                )}

                {kind === 'restaurant_owner' && (
                    <>
                        <RestaurantPicker osm={osm} onOsm={setOsm} manual={manual} onManual={setManual} />
                        <div className="signup-section">
                            <OpeningHoursEditor value={hours} onChange={setHours} />
                        </div>
                    </>
                )}

                <form onSubmit={submit} className="signup-form">
                    <h2 className="signup-form-title">Your details</h2>
                    <label className="signup-field">
                        Full name
                        <input autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required maxLength={200} />
                    </label>
                    <label className="signup-field">
                        Email
                        <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    </label>
                    <label className="signup-field">
                        Password
                        <span className="signup-password">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                minLength={8}
                            />
                            <button
                                type="button"
                                className="signup-eye"
                                aria-label={showPassword ? 'Hide the password' : 'Show the password'}
                                aria-pressed={showPassword}
                                onClick={() => setShowPassword((v) => !v)}
                            >
                                {showPassword ? '🙈' : '👁'}
                            </button>
                        </span>
                        <span className="signup-hint">At least 8 characters.</span>
                    </label>
                    <label className="signup-field">
                        Phone{kind === 'courier' ? '' : ' (optional)'}
                        <input type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required={kind === 'courier'} />
                    </label>
                    {kind === 'courier' && (
                        <fieldset className="signup-vehicles">
                            <legend>Vehicle</legend>
                            {VEHICLES.map((v) => (
                                <label key={v.value} className={`signup-vehicle${vehicle === v.value ? ' is-chosen' : ''}`}>
                                    <input type="radio" name="vehicle" checked={vehicle === v.value} onChange={() => setVehicle(v.value)} />
                                    <span aria-hidden="true">{v.icon}</span> {v.label}
                                </label>
                            ))}
                        </fieldset>
                    )}
                    {error && <p className="signup-alert" role="alert">{error}</p>}
                    <button type="submit" className="signup-submit" disabled={busy}>{busy ? 'Creating...' : 'Create account'}</button>
                </form>

                <div className="signup-login">
                    <span>Already have an account?</span>
                    <Link to="/login" className="signup-ghost">Log in</Link>
                </div>
            </div>
        </main>
    );
}
