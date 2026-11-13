import { http } from './http';

export type OrderStatus =
    | 'pending_payment' | 'placed' | 'accepted' | 'ready_for_pickup'
    | 'picked_up' | 'delivered' | 'cancelled' | 'rejected' | 'expired';

export type PaymentStatus = 'pending' | 'authorized' | 'voided' | 'captured' | 'capture_failed';

export interface OrderItem {
    menuItemId: string | null;   // null if the menu item was deleted later
    name: string;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
}

export interface Order {
    id: string;
    orderCode: string;           // BF-XXXXX
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    restaurant: { id: string; name: string };
    items: OrderItem[];
    subtotalMinor: number;
    deliveryFeeMinor: number;
    totalMinor: number;
    currency: string;
    deliveryDistanceM: number;
    deliveryAddress: {           // snapshot taken at checkout
        label: string | null;
        street: string;
        details: string | null;
        city: string;
        lat: number;
        lng: number;
    };
    paymentExpiresAt: string;    // ISO date: Date objects arrive as strings in JSON
    createdAt: string;
}

export interface OrderSummary {
    id: string;
    orderCode: string;
    status: OrderStatus;
    totalMinor: number;
    currency: string;
    createdAt: string;
    restaurantName: string;
    itemCount: number;
}

// The caller creates the idempotency key once per checkout attempt and passes the same key again on a retry.
export function createOrder(expectedTotalMinor: number, idempotencyKey: string): Promise<Order> {
    return http<Order>(`/orders`, {
         method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ expectedTotalMinor })
    });
}

// Newest first. For the next page, pass the id of the last order you got as `before`.
export function listOrders(limit = 20, before?: string): Promise<OrderSummary[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) {
        params.set('before', before);
    }
    return http<OrderSummary[]>(`/orders?${params}`);
}

export function getOrder(id: string): Promise<Order> {
    return http<Order>(`/orders/${id}`);
}