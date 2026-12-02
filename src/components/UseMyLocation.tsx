import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/http';
import { reverseAddress, type OsmPlace } from '../api/catalog';

// Future idea #3: "Use my location". Asks the browser for the position only when the button is pressed
// (the developer's choice 2026-11-27, after trying a prompt on page load: never ask before the visitor wants it).
// Every failure says why and what to do (the design's message table); the address search next to it always stays usable.
// - lookupAddress false (home page): the place is just the position ("Your location").
// - lookupAddress true (new address): the position is turned into a street address by the API (reverse),
//   and the customer still checks it in the form before saving. The raw position is never stored.

const TIMEOUT_MS = 10_000;
const ROUGH_ACCURACY_M = 1000;

type Props = { onPlace: (place: OsmPlace, note: string | null) => void; lookupAddress?: boolean };

function positionError(err: GeolocationPositionError): { text: string; retry: boolean } {
    switch (err.code) {
        case err.PERMISSION_DENIED:
            return { text: 'Location access is off. Allow it for this site to use your location.', retry: true };
        case err.POSITION_UNAVAILABLE:
            return { text: "We couldn't find your position. Check that location services are on for your device.", retry: true };
        case err.TIMEOUT:
            return { text: 'Finding your location is taking too long. Weak signal? Try again or type your address.', retry: true };
        default:
            return { text: "We couldn't get your location. Type your address instead.", retry: true };
    }
}

function getPosition(): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 60_000 }),
    );
}

export function UseMyLocation({ onPlace, lookupAddress = false }: Props) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [canRetry, setCanRetry] = useState(false);

    // While "blocked" is shown we listen to the browser's permission: the visitor fixes it in the site settings
    // without touching the page, so the message would otherwise stay. One listener at a time, removed on unmount.
    const watched = useRef<PermissionStatus | null>(null);
    function stopWatching() {
        if (watched.current) {
            watched.current.onchange = null;
            watched.current = null;
        }
    }
    useEffect(() => stopWatching, []);

    async function locate() {
        stopWatching();
        setMessage(null);
        setCanRetry(false);
        if (!('geolocation' in navigator)) {
            setMessage("Your browser can't share your location. Type your address instead.");
            return;
        }
        if (!window.isSecureContext) {
            setMessage('Location only works on a secure (https) connection. Type your address instead.');
            return;
        }
        if (!navigator.onLine) {
            setMessage('You seem to be offline. Check your internet connection.');
            setCanRetry(true);
            return;
        }
        // Blocked earlier in the site settings: asking again would fail at once, so say where to change it.
        // (The Permissions API is not in every browser; without it we just ask.)
        try {
            const permission = await navigator.permissions?.query({ name: 'geolocation' });
            if (permission?.state === 'denied') {
                setMessage("Location is blocked for this site. Turn it on in your browser's site settings (the lock icon next to the address).");
                setCanRetry(true);   // fallback for browsers that do not report the change
                watched.current = permission;
                permission.onchange = () => {
                    if (permission.state === 'denied') return;
                    stopWatching();
                    setMessage(null);
                    setCanRetry(false);
                    // Allowed: the visitor pressed the button for exactly this, so go on. Reset to "ask": wait for a new press
                    // (asking now would open a browser prompt they did not ask for).
                    if (permission.state === 'granted') void locate();
                };
                return;
            }
        } catch {
            // no Permissions API: ask directly
        }

        setBusy(true);
        try {
            const pos = await getPosition();
            const { latitude: lat, longitude: lng, accuracy } = pos.coords;
            const rough = accuracy > ROUGH_ACCURACY_M
                ? `Your location is only approximate (±${Math.round(accuracy / 1000)} km). Check the address before saving.`
                : null;

            if (!lookupAddress) {
                onPlace({ osmId: `geo:${lat.toFixed(4)},${lng.toFixed(4)}`, displayName: 'Your location', lat, lng }, rough);
                return;
            }
            try {
                const { place } = await reverseAddress(lat, lng);
                if (!place) {
                    setMessage('We found your position but there is no street address there. Type your address instead.');
                    return;
                }
                // Keep the browser's own coordinates (more precise than the building OSM matched)
                onPlace({ ...place, lat, lng }, rough);
            } catch (err) {
                if (err instanceof ApiError && err.code === 'RATE_LIMITED') {
                    setMessage('Too many location lookups. Wait a few seconds and try again.');
                    setCanRetry(true);
                } else if (err instanceof ApiError) {   // the API answered (e.g. 502 OSM_UNAVAILABLE); a network failure is a TypeError
                    setMessage("We found your position but couldn't look up the street right now. Type your address instead.");
                } else {
                    setMessage('You seem to be offline. Check your internet connection.');
                    setCanRetry(true);
                }
            }
        } catch (err) {
            const { text, retry } = positionError(err as GeolocationPositionError);
            setMessage(text);
            setCanRetry(retry);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div>
            <button type="button" onClick={() => void locate()} disabled={busy}>
                {busy ? (lookupAddress ? 'Finding your location...' : 'Finding restaurants near you...') : 'Use my location'}
            </button>
            {message && (
                <p role="alert">
                    {message}{' '}
                    {canRetry && <button type="button" onClick={() => void locate()} disabled={busy}>Try again</button>}
                </p>
            )}
        </div>
    );
}
