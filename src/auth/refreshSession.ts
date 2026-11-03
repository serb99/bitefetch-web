import { refresh } from '../api/auth';
import { ApiError } from '../api/http';

const MAX_ATTEMPTS = 3;

// The refresh that is running right now, if any. It lives at module level on purpose,
// so every caller in this tab sees the same variable.
let inFlight: Promise<string> | null = null;

function wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function doRefresh(): Promise<string> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
            const { accessToken } = await refresh();
            return accessToken;
        } catch (err) {
            // 409: another tab rotated the token a moment ago. Wait and try again;
            // by then the shared cookie holds the new token.
            const raceAndTriesLeft = 
                err instanceof ApiError && 
                err.code === 'REFRESH_IN_PROGRESS' &&
                attempt < MAX_ATTEMPTS;

            if (!raceAndTriesLeft) {
                throw err;
            }
            await wait(150 * attempt);
        }
    }
    throw new Error('Refresh failed');
}

export function refreshSession(): Promise<string> {
    if (inFlight) {
        return inFlight;
    }
    inFlight = doRefresh().finally(() => {
        inFlight = null;
    });
    return inFlight;
}