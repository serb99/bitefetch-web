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

export type DeliveryError = 'ADDRESS_OUT_OF_RANGE' | 'NO_ROUTE' | 'ROUTING_UNAVAILABLE';

export interface Cart {
    restaurant: { id: string; name: string; orderable: boolean } | null;
    address: { id: string; label: string | null; street: string; city: string } | null;
    items: CartLine[];
    subtotalMinor: number;
    currency: string;
    minOrderMinor: number;
    meetsMinOrder: boolean;
    delivery: DeliveryQuote | null;
    deliveryError: DeliveryError | null;
    totalMinor: number | null;   // null until the fee is known (needs items + address + a route)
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