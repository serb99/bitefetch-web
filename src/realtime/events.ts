// Copy of bitefetch-api/src/realtime/events.ts: every socket.io event name and its data.
// Keep the two in step (like api/*.ts mirrors the HTTP shapes): a typo in an event name then
// fails the compile instead of silently never firing.

export interface OrderNudge {
    orderId: string;
    status: string;
    dispatchState: string;
}

export interface CourierPositionEvent {
    orderId: string;
    lat: number;
    lng: number;
    headingDeg: number | null;
    receivedAt: string;   // ISO time the server received it
}

// server → browser (sent by the API's event relay). Each is only a nudge: refetch over HTTP for the details,
// except courier.position, which carries the position itself.
export interface ServerToClientEvents {
    'order.new': (data: OrderNudge) => void;
    'order.updated': (data: OrderNudge) => void;
    'offer.created': (data: { offerId: string; orderId: string }) => void;
    'offer.closed': (data: { offerId: string; orderId: string; status: string }) => void;
    'courier.position': (data: CourierPositionEvent) => void;
    // Chat, to both sides' inbox rooms. A nudge: fetch messages afterSeq=<the last seq you have>
    // (also when seq jumps by more than 1: that is a gap to fill, never a reason to skip).
    'chat.message': (data: { conversationId: string; seq: number }) => void;
    'chat.updated': (data: { conversationId: string; status: string }) => void;
}

export type WatchResult = { ok: true } | { ok: false; code: 'VALIDATION_ERROR' | 'ORDER_NOT_FOUND' | 'INTERNAL_ERROR' };

// browser → server
export interface ClientToServerEvents {
    // Join the order's room; the ack says whether it worked. Rooms are lost on reconnect: send it again on every connect.
    'order.watch': (data: { orderId: string }, ack: (result: WatchResult) => void) => void;
    'order.unwatch': (data: { orderId: string }) => void;
}
