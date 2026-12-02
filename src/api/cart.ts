import { http } from './http';

export interface CartLine {
    menuItemId: string;
    name: string;
    unitPriceMinor: number;
    currency: string;
    quantity: number;
    lineTotalMinor: number;
    available: boolean;
}

export interface DeliveryQuote {
    distanceM: number;
    durationS: number;
    feeMinor: number;
}

// Robot delivery. 'robot' rides the sidewalk (up to 2 km), 'robot_car' the road beyond that.
export type RobotVehicle = 'robot' | 'robot_car';

export interface RobotQuote {
    vehicle: RobotVehicle;
    distanceM: number;
    feeMinor: number;
    etaS: number;   // robot travel time from the restaurant (6 km/h on foot, car time x 1.25 by car)
}

export type DeliveryError ='ADDRESS_OUT_OF_RANGE' | 'NO_ROUTE' | 'ROUTING_UNAVAILABLE';

export interface Cart {
    restaurant: { id: string; name: string; orderable: boolean } | null;
    address: { id: string; label: string | null; street: string; city: string } | null;
    items: CartLine[];
    subtotalMinor: number;
    currency: string;
    minOrderMinor: number;
    meetsMinOrder: boolean;
    delivery: DeliveryQuote | null;   // the human courier quote
    deliveryError: DeliveryError | null;
    totalMinor: number | null;   // subtotal + human fee; null until the fee is known (needs items + address + a route)
    // null when the fee is unknown or robots are off (the API has no Stripe test key)
    robotDelivery: RobotQuote | null;
    robotTotalMinor: number | null;   // subtotal + robot fee: the total to send with deliveryMode 'robot'
}

// Every change returns the whole updated cart, so the UI never computes totals itself.
export function getCart(): Promise<Cart> {
    return http<Cart>('/cart');
}

// Sets the quantity (1..50); it does not add to it.
export function setCartItem(menuItemId: string, restaurantId: string, quantity: number): Promise<Cart> {
     return http<Cart>(`/cart/items/${menuItemId}`, {
         method: 'PUT',
         body: JSON.stringify({ restaurantId, quantity }),
     });
}

export function removeCartItem(menuItemId: string): Promise<Cart> {
    return http<Cart>(`/cart/items/${menuItemId}`, { method: 'DELETE' });
}

export function clearCart(): Promise<Cart> {
    return http<Cart>('/cart', { method: 'DELETE' });
}

export function setCartAddress(addressId: string): Promise<Cart> {
     return http<Cart>('/cart/address', { method: 'PUT', body: JSON.stringify({ addressId }) });
}