import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listNearby, type NearbyRestaurant, type OsmPlace } from '../api/catalog';

const RADIUS_KM = 5;

export function NearbyRestaurants({ place }: { place: OsmPlace }){
    const [restaurants, setRestaurants] = useState<NearbyRestaurant[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        listNearby(place.lat, place.lng, RADIUS_KM)
            .then((list) => {
                if (!cancelled) setRestaurants(list);
            })
            .catch(() => {
                if (!cancelled) setError('Could not load restaurants, try again');
            });
        
        return () => {
            cancelled = true;
        };
    }, [place.lat, place.lng]);

    if (error) {
        return <p role="alert">{error}</p>;
    }
    if (restaurants === null) {
        return <p>Loading restaurants...</p>;
    }
    if (restaurants.length === 0) {
        return <p>No restaurants deliver near this address yet.</p>;
    }
    
    return (
        <ul>
            {restaurants.map((r) => (
                <li key={r.id}>
                    {/* The whole card is the link: one big target, easy to tap on a phone. Still a link (not a button)
                        because it navigates: long-press / middle-click "open in new tab" keeps working. */}
                    <Link to={`/restaurants/${r.id}`} className="restaurant-card">
                        <span className="restaurant-card-name">{r.name}</span>
                        {r.address && <span className="restaurant-card-address">{r.address}</span>}
                        <span className="restaurant-card-meta">
                            {r.distanceKm} km{r.orderable ? '' : ' · closed now'}
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}