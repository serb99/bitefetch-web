import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CartContext } from './cartContext';
import { useAuth } from '../auth/useAuth';
import { getCart, setCartItem, removeCartItem, clearCart, setCartAddress, type Cart } from '../api/cart';

// The cart is stored together with the user it belongs to,
// so after a logout or a user switch the old cart is never shown.
interface OwnedCart {
    userId: string;
    cart: Cart;
}

export function CartProvider({ children }: { children: ReactNode }){
    const { user } = useAuth();
    // Only customers have a cart: /cart answers 403 to the other roles.
    const userId = user?.role === 'customer' ? user.id : null;

    const [owned, setOwned] = useState<OwnedCart | null>(null);
    // Every request gets the next number; only the newest response may replace the cart.
    const latestRequest = useRef(0);

    const run = useCallback(
         async (request: () => Promise<Cart>): Promise<Cart> => {
            if (userId === null) {
                throw new Error('Only customers have a cart');
            }
            const requestNo = ++latestRequest.current;
            const cart = await request();
            if (requestNo === latestRequest.current) {
                setOwned({ userId, cart });
            }
            return cart;
         }, [userId]
    );

     const refresh = useCallback(async () => {
        await run(getCart);
     }, [run]);

     // Load the cart when a customer logs in (or the session is restored).
     useEffect(() => {
        if (userId === null) return;
        refresh().catch(() => {
            // only the header count depends on this; the cart page loads again and shows the error
        });
     }, [userId, refresh])

      const setItem = useCallback(
        (menuItemId: string, restaurantId: string, quantity: number) => 
            run(() => setCartItem(menuItemId, restaurantId, quantity)),
        [run]
      );
      const removeItem = useCallback((menuItemId: string) => run(() => removeCartItem(menuItemId)), [run]);
      const clear = useCallback(() => run(clearCart), [run]);
      const setAddress = useCallback((addressId: string) => run(() => setCartAddress(addressId)), [run]);

      const cart = (owned !== null && owned.userId === userId) ? owned.cart : null;
      const itemCount = cart ? cart.items.reduce((sum, line) => sum + line.quantity, 0) : 0;

      const value = useMemo(
        () => ({ cart, itemCount, refresh, setItem, removeItem, clear, setAddress }),
        [cart, itemCount, refresh, setItem, removeItem, clear, setAddress]
      );
      return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}