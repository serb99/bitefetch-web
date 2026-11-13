import { createContext } from 'react';
import type { Cart } from '../api/cart';

export interface CartContextValue {
    cart: Cart | null;   // null: not loaded yet, logged out, or not a customer
    itemCount: number;   // sum of quantities, for the header
    refresh: () => Promise<void>;
    setItem: (menuItemId: string, restaurantId: string, quantity: number) => Promise<Cart>;
    removeItem: (menuItemId: string) => Promise<Cart>;
    clear: () => Promise<Cart>;
    setAddress: (addressId: string) => Promise<Cart>;
}

export const CartContext = createContext<CartContextValue | null>(null);