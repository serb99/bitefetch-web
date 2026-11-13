import { useState, type FormEvent } from 'react';
import { searchAddresses, type OsmPlace } from '../api/catalog';
import { ApiError } from '../api/http';

function messageFor(err: unknown): string {
    if (err instanceof ApiError) {
        if (err.code === 'RATE_LIMITED') {
            return 'Too many searches, try again in a minute';
        }
        if (err.code === 'OSM_UNAVAILABLE') {
            return 'Address search is not available right now, try again later';
        }
    }
    return 'Something went wrong, try again';
}

export function AddressSearch({ onPick }: {onPick: (place: OsmPlace) => void}){
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<OsmPlace[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [searching, setSearching] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>){
        e.preventDefault();
        const q = query.trim();
        if (q.length < 3) {
            setError('Type at least 3 characters');
            return;
        }
        setError(null);
        setSearching(true);
        try{
            setResults(await searchAddresses(q));
        } catch (err) {
            setResults(null);
            setError(messageFor(err));
        } finally {
            setSearching(false);
        }
    }

    return (
        <section>
            <form onSubmit={handleSubmit}>
                <label>
                    Delivery address
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Street, number, city"
                    />
                </label>
                <button type="submit" disabled={searching}>
                    {searching ? 'Searching...' : 'Search'}
                </button>
            </form>

            {error && <p role="alert">{error}</p>}
            {results && results.length === 0 && <p>No addresses found</p>}
            {results && results.length > 0 && (
                <ul>
                    {results.map((place) => (
                        <li key={place.osmId}>
                            <button type="button" onClick={() => onPick(place)}>
                                {place.displayName}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}