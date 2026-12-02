import { useCallback, useEffect, useState } from 'react';
import { AddressSearch } from '../components/AddressSearch';
import { SavedAddresses } from '../components/SavedAddresses';
import { NearbyRestaurants } from '../components/NearbyRestaurants';
import type { OsmPlace } from '../api/catalog';
import { Navigate } from 'react-router-dom';
import { RoleBadge } from '../components/RoleBadge';
import { useAuth } from '../auth/useAuth';
import { UseMyLocation } from '../components/UseMyLocation';
import { Logo } from '../components/Logo';
import './Home.css';

// The place restaurants are searched around, with its note ("your location is only approximate"):
// one state, so a later choice always replaces both together.
type Choice = { place: OsmPlace; note: string | null };

// The last choice is remembered for this browser tab (sessionStorage: gone when the tab closes), so coming back from a
// menu ("← All restaurants", the Back button) shows the same restaurants again. It is stored per account ("visitor" when
// not logged in): someone else logging in on the same computer never sees your address (see loadChoice for the one
// exception: a visitor's choice carries over to the account that logs in).
const STORAGE_KEY = 'bitefetch.home.choice';

function loadChoice(owner: string): Choice | null {
    try {
        const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as
            | { owner?: unknown; choice?: { place?: Partial<OsmPlace>; note?: unknown } }
            | null;
        const place = saved?.choice?.place;
        // Whose choice it is: this account's, or a visitor's search just before logging in (the same person, in this tab).
        // Never the other way: an account's address is not shown to a visitor or to another account.
        const mine = saved?.owner === owner || (saved?.owner === 'visitor' && owner !== 'visitor');
        // anything odd in storage (an old format, a hand edit) is ignored, never trusted
        if (
            !mine ||
            !place ||
            typeof place.osmId !== 'string' ||
            typeof place.displayName !== 'string' ||
            !Number.isFinite(place.lat) ||
            !Number.isFinite(place.lng)
        ) {
            return null;
        }
        const note = typeof saved.choice?.note === 'string' ? saved.choice.note : null;
        return { place: { osmId: place.osmId, displayName: place.displayName, lat: place.lat!, lng: place.lng! }, note };
    } catch {
        return null;   // storage disabled or broken JSON: start empty
    }
}

function saveChoice(owner: string, choice: Choice): void {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, choice }));
    } catch {
        // storage full or disabled: the page still works, it just will not remember
    }
}

// "Where should we bring it?" + the restaurants. Mounted once the session check is done (key = owner), so the
// remembered choice of the right account is read when it starts.
function DeliveryPicker({ owner, isCustomer }: { owner: string; isCustomer: boolean }) {
    const [choice, setChoice] = useState<Choice | null>(() => loadChoice(owner));
    const place = choice?.place ?? null;

    useEffect(() => {
        if (choice) saveChoice(owner, choice);
    }, [owner, choice]);

    const pick = useCallback((p: OsmPlace, note: string | null = null) => setChoice({ place: p, note }), []);
    // Only fills an empty choice: what was picked (or remembered) must not be overwritten by the late default address
    const pickIfEmpty = useCallback(
        (p: OsmPlace, note: string | null = null) => setChoice((current) => current ?? { place: p, note }),
        [],
    );

    return (
        <>
            <section className="home-panel">
                <h2>Where should we bring it?</h2>
                {isCustomer && (
                    <SavedAddresses selectedKey={place?.osmId ?? null} onPick={(p) => pick(p)} onDefault={(p) => pickIfEmpty(p)} />
                )}
                {/* Future idea #3: restaurants near the browser's position, without typing an address.
                    The browser asks for permission only when the button is pressed; nothing is shown before a choice. */}
                <div className="home-locate">
                    <UseMyLocation onPlace={pick} />
                </div>
                <p className="home-or">or type it in</p>
                <AddressSearch onPick={(p) => pick(p)} />
                {place && <p className="home-delivering">Delivering to: {place.displayName}</p>}
                {choice?.note && <p className="home-note">{choice.note}</p>}
            </section>

            {place && (
                <section className="home-results">
                    <h2>Restaurants near you</h2>
                    <NearbyRestaurants key={place.osmId} place={place} />
                </section>
            )}
        </>
    );
}

export default function Home() {
    const { user, status } = useAuth();
    const [mascotRunning, setMascotRunning] = useState(false);

    // Only customers order food: the other roles start on their own screen
    if (user?.role === 'restaurant_owner') {
        return <Navigate to="/owner/orders" replace />;
    }
    if (user?.role === 'courier') {
        return <Navigate to="/courier" replace />;
    }
    if (user?.role === 'admin') {
        return <Navigate to="/admin" replace />;
    }

    const owner = status === 'loading' ? null : user ? `user:${user.id}` : 'visitor';

    return (
        <main className="home cartoon-page">
            {/* only customers get here (the other roles are redirected above); RoleBadge shows nothing for them.
                No "Logged in as ..." line: the header shows who is logged in and has the Log in / Log out button. */}
            <RoleBadge />

            <section className="home-hero">
                {/* the mascot from the header: on hover it plays its getaway on a loop (zip off, skid back in) */}
                <div
                    className="home-mascot"
                    aria-hidden="true"
                    onMouseEnter={() => setMascotRunning(true)}
                    onMouseLeave={() => setMascotRunning(false)}
                >
                    <Logo size={112} running={mascotRunning} />
                </div>
                <div>
                    <h1 className="home-title">
                        The home of virtual food, <span className="home-title-accent">right at your fingertips.</span>
                    </h1>
                    <p className="home-tagline">Relax and take a bite. We do the fetching.</p>
                </div>
            </section>

            {/* while the session check runs (a split second) the panel waits, so it starts with the right account's choice */}
            {owner && <DeliveryPicker key={owner} owner={owner} isCustomer={user?.role === 'customer'} />}
        </main>
    );
}
