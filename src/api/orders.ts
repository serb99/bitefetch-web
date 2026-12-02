import { http } from './http';

export type OrderStatus =
    | 'pending_payment' | 'placed' | 'accepted' | 'ready_for_pickup'
    | 'picked_up' | 'delivered' | 'cancelled' | 'rejected' | 'expired';

export type DispatchState = 'not_started' | 'searching' | 'no_courier' | 'assigned';

// A human courier or a BiteFetch robot
export type DeliveryMode = 'human' | 'robot';

export type PaymentStatus ='pending' | 'authorized' | 'voided' | 'captured' | 'capture_failed';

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
    paymentAttempts: number;     // declined card attempts so far
    maxPaymentAttempts: number;  // at this number the order expires (platform setting)
    lastPaymentError: string | null;  // Stripe's message for the last decline, safe to show
    cancelReason: string | null;      // payment_window, too_many_attempts, abandoned_checkout, ...
    cancelNote: string | null;        // free text given with the cancel or the reject
    // no_courier: the courier search gave up; with no courier assigned the customer may cancel
    dispatchState: DispatchState;
    deliveryMode: DeliveryMode;  // chosen at checkout
    createdAt: string;
}

// POST /orders answers with the order plus the secret the payment form needs.
// null: Stripe was down at checkout; the order page asks GET /orders/:id/payment instead.
export interface CreatedOrder extends Order {
    clientSecret: string | null;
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

export type VehicleType = 'bike' | 'scooter' | 'car' | 'robot' | 'robot_car';
export type Leg = 'to_restaurant' | 'to_customer';

export interface LatLng {
    lat: number;
    lng: number;
}

export interface CourierPosition extends LatLng {
    headingDeg: number | null;
    ageS: number;      // seconds since the server received it
    stale: boolean;    // too old to trust: show the marker greyed out
}

export interface OrderTracking {
    orderId: string;
    status: OrderStatus;
    leg: Leg | null;                       // null: no courier yet, or the order is finished
    restaurant: LatLng & { name: string };
    destination: LatLng;                   // the delivery address
    courier: {
        firstName: string;
        vehicleType: VehicleType;
        isRobot: boolean;                  // The customer meets it at the street
        position: CourierPosition | null;  // null: the courier never sent a position
    } | null;
}

export interface Route {
    distanceM: number;
    durationS: number;   // OSRM car time: not the ETA, use the order's estimated times
    polyline: string;    // encoded (Google polyline, precision 5): decode before drawing
}

export interface OrderRoute {
    leg: Leg | null;
    route: Route | null;   // null: no leg, no courier position yet, or routing failed
}

// The caller creates the idempotency key once per checkout attempt and passes the same key again on a retry.
// expectedTotalMinor is the total of the chosen mode: cart.totalMinor (human) or cart.robotTotalMinor (robot).
export function createOrder(
    expectedTotalMinor: number,
    deliveryMode: DeliveryMode,
    idempotencyKey: string,
): Promise<CreatedOrder> {
    return http<CreatedOrder>(`/orders`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ expectedTotalMinor, deliveryMode })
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

export function getOrderPayment(id: string): Promise<{ clientSecret: string }> {
    return http<{ clientSecret: string }>(`/orders/${id}/payment`);
}

export function cancelOrder(id: string): Promise<Order> {
    return http<Order>(`/orders/${id}/cancel`, { method: 'POST' });
}

export function getOrderTracking(id: string): Promise<OrderTracking> {
    return http<OrderTracking>(`/orders/${id}/tracking`);
}

export function getOrderRoute(id: string): Promise<OrderRoute> {
    return http<OrderRoute>(`/orders/${id}/route`);
}