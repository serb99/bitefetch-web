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
                    <Link to={`/restaurants/${r.id}`}>{r.name}</Link>
                    <div>{r.address}</div>
                    <div>
                        {r.distanceKm} km {r.orderable ? '' : '· closed now'}
                    </div>
                </li>
            ))}
        </ul>
    );
}