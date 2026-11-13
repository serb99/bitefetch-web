import { useState } from 'react';
import { AuthStatus } from '../components/AuthStatus';
import { AddressSearch } from '../components/AddressSearch';
import type { OsmPlace } from '../api/catalog';
import { NearbyRestaurants } from '../components/NearbyRestaurants';

export default function Home() {
    const [place, setPlace] = useState<OsmPlace | null>(null);

    return (
        <main>
            <AuthStatus />
            <h1>Order food</h1>
            <AddressSearch onPick={setPlace} />
            {place && <p>Delivering to: {place.displayName}</p>}
            {place && <NearbyRestaurants key={place.osmId} place={place}/>}
        </main>
    )
}