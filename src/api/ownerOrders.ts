import { http } from './http';

export type BoardStatus = 'placed' | 'accepted' | 'ready_for_pickup';

// One card on the kitchen board. No customer data on purpose (the API never sends it).
export interface BoardOrder {
    id: string;
    orderCode: string;
    status: BoardStatus;
    subtotalMinor: number;
    currency: string;
    placedAt: string;
    acceptDeadline: string | null;    // placed: answer before this or the order is lost
    prepMinutes: number | null;
    estimatedReadyAt: string | null;  // accepted: when the kitchen promised it
    readyAt: string | null;           // ready_for_pickup: since when it waits for the courier
    cancelRequestPending: boolean;    // a cancel request waits for the admin
    items: BoardItem[];
}

export interface BoardItem {
    menuItemId: string | null;   // null: the dish was deleted after the order, cannot be marked sold out
    name: string;
    quantity: number;
}

export type RejectReason = 'out_of_stock' | 'too_busy' | 'closing_soon' | 'other';
export type CancelReason = 'out_of_stock' | 'kitchen_issue' | 'too_busy' | 'other';

// note is required by the API when reasonCode is 'other'
export interface ReasonBody<R extends string> {
    reasonCode: R;
    note?: string;
}

export interface CancelRequest {
    id: string;
    orderId: string;
    status: 'pending' | 'approved' | 'rejected' | 'superseded';
    reasonCode: CancelReason;
    note: string | null;
    createdAt: string;
    decidedAt: string | null;
}

// What every action answers. The board refetches after an action, so we only need the new status.
export interface ActionResult {
    id: string;
    status: string;
}

function post<T>(path: string, body?: unknown): Promise<T> {
    return http<T>(`/owner/orders${path}`, {
        method: 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

// Most urgent first: new orders by deadline, then preparing by ready time, then ready by ready_at.
export function getBoard(): Promise<BoardOrder[]> {
    return http<BoardOrder[]>('/owner/orders');
}

// prepMinutes: 10-60 in steps of 5. Left out: the platform default.
export function acceptOrder(id: string, prepMinutes?: number): Promise<ActionResult> {
    return post<ActionResult>(`/${id}/accept`, prepMinutes === undefined ? undefined : { prepMinutes });
}

// unavailableItemIds: menu items of this order the kitchen ran out of → unavailable at this restaurant
export interface RejectBody extends ReasonBody<RejectReason> {
    unavailableItemIds?: string[];
}

export function rejectOrder(id: string, body: RejectBody): Promise<ActionResult> {
    return post<ActionResult>(`/${id}/reject`, body);
}

export function markReady(id: string): Promise<ActionResult> {
    return post<ActionResult>(`/${id}/ready`);
}

// Only while accepted (food not ready yet)
export function cancelOrder(id: string, body: ReasonBody<CancelReason>): Promise<ActionResult> {
    return post<ActionResult>(`/${id}/cancel`, body);
}

// Only while ready_for_pickup: asks the admin; the order is not cancelled yet
export function requestCancellation(id: string, body: ReasonBody<CancelReason>): Promise<CancelRequest> {
    return post<CancelRequest>(`/${id}/cancel-request`, body);
}
