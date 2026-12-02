import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/http';
import { getOrder, type Order } from '../api/orders';
import { useCart } from '../cart/useCart';
import { useConfirm } from '../confirm/useConfirm';

const MAX_QUANTITY = 50;   // the cart API's limit per line

interface Line {
    menuItemId: string;
    name: string;
    quantity: number;
}

// One line per dish (summed if the order listed it twice). Dishes deleted since the order have no id.
function linesOf(order: Order): { lines: Line[]; gone: string[] } {
    const byId = new Map<string, Line>();
    const gone: string[] = [];
    for (const item of order.items) {
        if (item.menuItemId === null) {
            gone.push(item.name);
            continue;
        }
        const line = byId.get(item.menuItemId);
        if (line) {
            line.quantity = Math.min(MAX_QUANTITY, line.quantity + item.quantity);
        } else {
            byId.set(item.menuItemId, { menuItemId: item.menuItemId, name: item.name, quantity: Math.min(MAX_QUANTITY, item.quantity) });
        }
    }
    return { lines: [...byId.values()], gone };
}

interface Props {
    orderId: string;
    order?: Order;   // the order page already has it; the orders list loads it on click
}

// Puts the dishes of a past order back into the cart, at TODAY's prices, then opens the cart.
// Uses the normal cart endpoints (no reorder endpoint): one PUT per dish. A dish that is now unavailable or
// gone is skipped and named; the customer still sees everything in the cart before paying.
export function RepeatOrderButton({ orderId, order }: Props) {
    const { cart, setItem, clear } = useCart();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [working, setWorking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [skipped, setSkipped] = useState<string[] | null>(null);

    async function repeat() {
        setError(null);
        setSkipped(null);

        // The cart holds one restaurant and the API SETS quantities: mixing with what is there would be
        // confusing, so a non-empty cart is replaced, after asking.
        if (cart && cart.items.length > 0) {
            const from = cart.restaurant ? ` from ${cart.restaurant.name}` : '';
            const sure = await confirm({
                title: 'Replace your cart?',
                message: `Your cart already has items${from}. They are swapped for this order's dishes.`,
                confirmLabel: 'Replace',
                cancelLabel: 'Keep my cart',
                icon: '🛒',
            });
            if (!sure) return;
        }

        setWorking(true);
        try {
            const source = order ?? await getOrder(orderId);
            const { lines, gone } = linesOf(source);
            if (cart && cart.items.length > 0) {
                await clear();   // keeps the cart's delivery address
            }

            const notAdded = [...gone];
            let added = 0;
            // One after the other: parallel PUTs on the same cart would only queue on its row lock anyway
            for (const line of lines) {
                try {
                    await setItem(line.menuItemId, source.restaurant.id, line.quantity);
                    added++;
                } catch (err) {
                    if (err instanceof ApiError && (err.code === 'ITEM_UNAVAILABLE' || err.code === 'MENU_ITEM_NOT_FOUND')) {
                        notAdded.push(line.name);
                        continue;
                    }
                    throw err;   // the restaurant is gone, the network failed, ...: stop
                }
            }

            if (added === 0) {
                setError('None of these dishes can be ordered right now.');
            } else if (notAdded.length > 0) {
                setSkipped(notAdded);   // stay here so the customer reads what is missing
            } else {
                navigate('/cart');
            }
        } catch (err) {
            setError(err instanceof ApiError && err.code === 'RESTAURANT_NOT_FOUND'
                ? 'This restaurant no longer takes orders.'
                : 'Could not repeat the order, try again.');
        } finally {
            setWorking(false);
        }
    }

    return (
        <div>
            <button type="button" onClick={() => void repeat()} disabled={working || cart === null}>
                {working ? 'Adding...' : 'Repeat order'}
            </button>
            {error && <p role="alert">{error}</p>}
            {skipped && (
                <p role="status">
                    Added to your cart, except: {skipped.join(', ')} (not available any more).{' '}
                    <Link to="/cart">Go to the cart</Link>
                </p>
            )}
        </div>
    );
}
