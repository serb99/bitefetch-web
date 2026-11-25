import { useCallback, useState } from 'react';
import { AuthStatus } from '../components/AuthStatus';
import { AddressSearch } from '../components/AddressSearch';
import { SavedAddresses } from '../components/SavedAddresses';
import { NearbyRestaurants } from '../components/NearbyRestaurants';
import type { OsmPlace } from '../api/catalog';
import { Navigate } from 'react-router-dom';
import { RoleBadge } from '../components/RoleBadge';
import { useAuth } from '../auth/useAuth';

export default function Home() {
    const { user } = useAuth();
    const [place, setPlace] = useState<OsmPlace | null>(null);

    // Only fills an empty choice: if the customer already searched, the default must not overwrite it.
    const pickDefault = useCallback((p: OsmPlace) => setPlace((current) => current ?? p), []);

    // An owner has nothing to order: their home is the kitchen board (other roles get dashboards in M12)
    if (user?.role === 'restaurant_owner') {
        return <Navigate to="/owner/orders" replace />;
    }

     return (
        <main>
            {/* couriers and admins land here until they get their own pages (M12); nothing for customers */}
            <RoleBadge />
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