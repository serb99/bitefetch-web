import { useEffect, useState } from 'react';
import { listAddresses, type Address } from '../api/addresses';
import type { OsmPlace } from '../api/catalog';

// NearbyRestaurants only needs lat/lng and a stable key, so a saved address is turned into the same shape.
function toPlace(a: Address): OsmPlace {
    const line = `${a.street}, ${a.city}`;
    return {
        osmId: `address-${a.id}`,
        displayName: a.label ? `${a.label} · ${line}` : line,
        lat: a.lat,
        lng: a.lng,
    };
}

interface SavedAddressesProps {
    selectedKey: string | null;                 // osmId of the place shown now
    onPick: (place: OsmPlace) => void;          // the customer clicked an address
    onDefault: (place: OsmPlace) => void;       // called once after loading, with the default address
}

export function SavedAddresses({ selectedKey, onPick, onDefault }: SavedAddressesProps) {
    const [addresses, setAddresses] = useState<Address[] | null>(null);

    useEffect(() => {
        let cancelled = false;
        listAddresses()
            .then((list) => {
                if (cancelled) return;
                setAddresses(list);
                const preferred = list.find((a) => a.isDefault) ?? list[0];
                if (preferred) onDefault(toPlace(preferred));
            })
            // The search below still works, so a failed load just hides this list.
            .catch(() => {
                if (!cancelled) setAddresses([]);
            });
        return () => {
            cancelled = true;
        };
    }, [onDefault]);

    if (!addresses || addresses.length === 0) return null;

     return (
        <section>
            <h2>Your addresses</h2>
            <ul>
                {addresses.map((a) => {
                    const place = toPlace(a);
                    const selected = place.osmId === selectedKey;
                    return (
                        <li key={a.id}>
                            <button type="button" aria-pressed={selected} onClick={() => onPick(place)}>
                                {selected ? '✓ ' : ''}{place.displayName}{a.isDefault ? ' (default)' : ''}
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}