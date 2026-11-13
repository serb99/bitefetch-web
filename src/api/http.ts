// The access token lives only in this variable. A page reload loses it on purpose:
// the refresh cookie brings it back.
let accessToken: string | null = null;
// Set by AuthProvider: refreshes the session and stores the new token.
let refreshHandler: (() => Promise<void>) | null = null;

export function setAccessToken(token: string | null): void {
    accessToken = token;
}

export function setRefreshHandler(handler: (() => Promise<void>) | null): void {
    refreshHandler = handler;
}

export class ApiError extends Error {
    status: number;
    code: string;
    details: unknown;

    constructor(status: number, code: string, message: string, details: unknown) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

// The shape of every error the API sends: { error: { code, message, details } }
interface ErrorBody {
    error?: { code?: string; message?: string; details?: unknown };
}

export async function http<T>(path: string, options: RequestInit = {}, allowRetry = true): Promise<T>{
    const headers = new Headers(options.headers);
    if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }
    if (accessToken) {
        headers.set('Authorization', `Bearer ${accessToken}`);
    }

    // credentials: 'include' makes the browser store and send the refresh cookie.  
    const res = await fetch(`/api${path}`, { ...options, headers, credentials: 'include' });

    // Expired access token: refresh once and repeat the request.
    // Never for /sessions (login, refresh, logout), or a failing refresh would call itself.
    if (res.status === 401 && allowRetry && refreshHandler && !path.startsWith('/sessions')) {
        let refreshed = false;
        try{
            await refreshHandler();
            refreshed = true;   
        }catch{
            // the session is really gone; fall through and report the original 401
        }
        if (refreshed) {
            return http<T>(path, options, false);
        }
    }
    if (res.status === 204) {
        return undefined as T;
    }

    // An error page that isn't JSON (for example nginx's 502) must not crash the parsing.
    const body: unknown = await res.json().catch(() => null);

    if (!res.ok) {
        const err = (body as ErrorBody | null)?.error;
        throw new ApiError(
            res.status,
            err?.code ?? 'UNKNOWN',
            err?.message ?? res.statusText,
            err?.details ?? null,
        );
    }

    return body as T;
}