import { useCallback, useState } from 'react';
import { AuthStatus } from '../components/AuthStatus';
import { AddressSearch } from '../components/AddressSearch';
import { SavedAddresses } from '../components/SavedAddresses';
import { NearbyRestaurants } from '../components/NearbyRestaurants';
import type { OsmPlace } from '../api/catalog';
import { useAuth } from '../auth/useAuth';

export default function Home() {
    const { user } = useAuth();
    const [place, setPlace] = useState<OsmPlace | null>(null);

    // Only fills an empty choice: if the customer already searched, the default must not overwrite it.
    const pickDefault = useCallback((p: OsmPlace) => setPlace((current) => current ?? p), []);

     return (
        <main>
            <AuthStatus />
            <h1>Order food</h1>
            {user?.role === 'customer' && (
                <SavedAddresses selectedKey={place?.osmId ?? null} onPick={setPlace} onDefault={pickDefault} />
            )}
            <AddressSearch onPick={setPlace} />
            {place && <p>Delivering to: {place.displayName}</p>}
            {place && <NearbyRestaurants key={place.osmId} place={place} />}
        </main>
    );
}