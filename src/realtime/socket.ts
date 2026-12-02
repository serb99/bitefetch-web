import { io, type Socket } from 'socket.io-client';
import { getAccessToken, refreshAccessToken } from '../api/http';
import type { ClientToServerEvents, ServerToClientEvents } from './events';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

// After an INTERNAL_ERROR in the handshake (the API's database hiccuped), try again this much later
const RETRY_AFTER_ERROR_MS = 5000;

// One socket for the whole tab, shared by every page. Started and stopped by RealtimeProvider with the login.
// - path: nginx forwards /api/socket.io/ to the API's /socket.io/
// - transports ['websocket']: straight to a WebSocket, no HTTP long-polling first (fewer requests, and two
//   API instances behind nginx would otherwise need sticky sessions)
// - auth as a FUNCTION: socket.io calls it on every (re)connect, so each handshake carries the current token
export const socket: AppSocket = io({
    path: '/api/socket.io',
    transports: ['websocket'],
    autoConnect: false,
    auth: (send) => send({ token: getAccessToken() ?? '' }),
});

let wanted = false;   // true while someone is logged in: only then do we reconnect
let retryTimer: number | undefined;

async function reconnectWithFreshToken(): Promise<void> {
    if (!wanted) return;
    // A failed refresh means the session is over: the refresh handler logs the UI out, and the
    // provider then calls stopRealtime(). Nothing to do here.
    if ((await refreshAccessToken()) && wanted) {
        socket.connect();
    }
}

// The handshake was refused. socket.io retries network errors by itself (socket.active stays true),
// but never a refusal from the server's middleware: those are handled here.
socket.on('connect_error', (err) => {
    if (socket.active) return;
    const code = (err as Error & { data?: { code?: string } }).data?.code ?? err.message;
    if (code === 'ACCESS_TOKEN_EXPIRED') {
        void reconnectWithFreshToken();
    } else if (code === 'INTERNAL_ERROR') {
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
            if (wanted) socket.connect();
        }, RETRY_AFTER_ERROR_MS);
    }
    // UNAUTHENTICATED / ACCOUNT_NOT_ACTIVE: stay offline; the pages keep their fallback polls
});

// 'io server disconnect' = the server closed it on purpose: the token expired (the API's timer) or the account
// was suspended. socket.io does not reconnect after that by itself. A fresh token decides which one it was:
// the refresh works → reconnect; it fails → logged out.
socket.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') {
        void reconnectWithFreshToken();
    }
});

export function startRealtime(): void {
    wanted = true;
    if (!socket.connected) {
        socket.connect();
    }
}

export function stopRealtime(): void {
    wanted = false;
    window.clearTimeout(retryTimer);
    socket.disconnect();
}
