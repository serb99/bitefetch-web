import { http } from './http';

// The courier's own app (API): position, online/offline, the offer, the current order.

export interface CourierState {
    vehicleType: string;
    availability: 'online' | 'offline';
    offlineReason: 'manual' | 'missed_offers' | 'no_position' | 'suspended' | null;
    wentOnlineAt: string | null;
    positionReceivedAt: string | null;
    positionFresh: boolean;
}

export interface CourierOffer {
    id: string;
    expiresAt: string;
    secondsLeft: number;
    restaurant: { name: string; address: string | null; lat: number; lng: number };
    distanceToRestaurantM: number | null;
    deliveryDistanceM: number;
    itemCount: number;
    estimatedReadyAt: string;
    readyAt: string | null;
}

export interface CourierOrder {
    id: string;
    orderCode: string;
    status: 'accepted' | 'ready_for_pickup' | 'picked_up';
    version: number;
    restaurant: { name: string; address: string | null; phone: string | null; lat: number; lng: number };
    customer: { firstName: string; street: string; details: string | null; city: string; lat: number; lng: number };
    items: { name: string; quantity: number }[];
    estimatedReadyAt: string;
    readyAt: string | null;
    pickedUpAt: string | null;
    estimatedDeliveryAt: string | null;
}

export type DeclineReason = 'too_far' | 'busy' | 'vehicle_unsuitable' | 'other';
export type ProblemCategory = 'customer_unreachable' | 'wrong_or_missing_items' | 'vehicle_issue' | 'restaurant_closed' | 'other';

export function getCourierState() {
    return http<CourierState>('/courier');
}

export function sendPosition(p: { lat: number; lng: number; accuracyM?: number | null; headingDeg?: number | null; speedMps?: number | null }) {
    return http<void>('/courier/position', {
        method: 'PUT',
        body: JSON.stringify({ ...p, recordedAt: new Date().toISOString() }),
    });
}

// Online needs a fresh position (409 POSITION_STALE otherwise)
export function setOnline(online: boolean) {
    return http<CourierState>('/courier/availability', { method: 'POST', body: JSON.stringify({ online }) });
}

export function getCurrentOffer() {
    return http<{ offer: CourierOffer | null }>('/courier/offers/current');
}

export function acceptOffer(id: string) {
    return http<{ orderId: string; orderCode: string }>(`/courier/offers/${id}/accept`, { method: 'POST' });
}

export function declineOffer(id: string, reason?: DeclineReason) {
    return http<unknown>(`/courier/offers/${id}/decline`, { method: 'POST', body: JSON.stringify(reason ? { reason } : {}) });
}

export function getCurrentCourierOrder() {
    return http<{ order: CourierOrder | null }>('/courier/orders/current');
}

// Both check the stored position: 409 POSITION_STALE or TOO_FAR_AWAY { distanceM, maxDistanceM }
export function pickUp(orderId: string) {
    return http<unknown>(`/courier/orders/${orderId}/pickup`, { method: 'POST' });
}

export function markDelivered(orderId: string) {
    return http<unknown>(`/courier/orders/${orderId}/deliver`, { method: 'POST' });
}

export function reportProblem(orderId: string, category: ProblemCategory, note?: string) {
    return http<unknown>(`/courier/orders/${orderId}/problems`, {
        method: 'POST',
        body: JSON.stringify(note ? { category, note } : { category }),
    });
}
