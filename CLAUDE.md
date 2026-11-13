# bitefetch-web

React frontend for BiteFetch. The API is in the sibling repo `bitefetch-api` (read its CLAUDE.md for endpoints and error codes).
Workflow rules (give code piece by piece to paste it, no git, no test runs) are in the workspace CLAUDE.md one level up.

## Stack
Vite, React, TypeScript, react-router-dom. No UI library. Styling is minimal on purpose; a styling pass comes later (maybe v0).
Dev server on 127.0.0.1:5173 (strictPort), opened through nginx at http://localhost:8080. There is no API base URL env var:
`api/http.ts` always calls the relative path `/api${path}`, and nginx strips `/api` and forwards to the API on port 3000.

## Structure (src/)
- api/: http.ts (fetch wrapper, Bearer token, 401 → refresh once and retry, except /sessions paths), auth.ts (login, getMe, Me), catalog.ts (address search, nearby restaurants, menu), addresses.ts, cart.ts, orders.ts (createOrder takes the Idempotency-Key from the caller)
- auth/: AuthProvider.tsx, authContext.ts (userId, token, profile, login/logout, session restore via refresh)
- cart/: CartProvider.tsx, cartContext.ts, useCart.ts (one cart for the app, stored with its userId, latestRequest counter so an old response never overwrites a newer one)
- components/: Header, CartButton and OrdersButton (cartoon links with CSS), AddressSearch, NearbyRestaurants (radius 5 km), PlaceOrderButton (checkout: same key after an unknown outcome, new key after a 4xx or a changed total)
- pages/: Home, RestaurantPage (/restaurants/:id, cartoon "Add"), AddressesPage (/addresses), CartPage (/cart), OrderPage (/orders/:id), OrdersPage (/orders, Load more with `before`)
- utils/: formatPrice.ts (Intl.NumberFormat, money comes as integer minor units), orderStatus.ts (status labels)

## Conventions
- Money: integer minor units from the API (EUR cents); format only when displaying.
- Ids are strings (bigint on the API side).
- Stale responses: effects use a `cancelled` flag in cleanup.
- Address search runs on submit, not while typing (Nominatim: 1 req/s, no autocomplete).
- API errors arrive as { error: { code, message, details? } }; check how http.ts exposes them before using `code`.

## Done
Login + session restore, 401 retry, header with profile, address search, nearby restaurants, menu page.
M4 screens: addresses, add to cart, cart, checkout, order page, orders list.

## Next
1. Try the checkout flow in the browser (not done yet).
2. M5: payment screen (Stripe) for orders in pending_payment.