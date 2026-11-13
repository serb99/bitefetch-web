# bitefetch-web

React frontend for BiteFetch. The API is in the sibling repo `bitefetch-api` (read its CLAUDE.md for endpoints and error codes).
Workflow rules (give code piece by piece to paste it, no git, no test runs) are in the workspace CLAUDE.md one level up.

## Stack
Vite, React, TypeScript, react-router-dom. No UI library. Styling is minimal on purpose; a styling pass comes later (maybe v0).
Dev server on 127.0.0.1:5173 (strictPort), opened through nginx at http://localhost:8080. There is no API base URL env var:
`api/http.ts` always calls the relative path `/api${path}`, and nginx strips `/api` and forwards to the API on port 3000.

## Structure (src/)
- api/: http.ts (fetch wrapper, Bearer token, 401 → refresh once and retry, except /sessions paths), auth.ts (login, signup, getMe, Me), catalog.ts (address search, nearby restaurants, menu)
- auth/: AuthProvider.tsx, authContext.ts (userId, token, profile, login/logout, session restore via refresh)
- components/: Header (nav, profile name, role pill, log in/out), AddressSearch, NearbyRestaurants (radius 5 km)
- pages/: Home (address search on submit, then nearby list, `key={place.osmId}` resets the list), RestaurantPage (/restaurants/:id)
- utils/formatPrice.ts (Intl.NumberFormat, money comes as integer minor units)

## Conventions
- Money: integer minor units from the API (EUR cents); format only when displaying.
- Ids are strings (bigint on the API side).
- Stale responses: effects use a `cancelled` flag in cleanup.
- Address search runs on submit, not while typing (Nominatim: 1 req/s, no autocomplete).
- API errors arrive as { error: { code, message, details? } }; check how http.ts exposes them before using `code`.

## Done
Login + session restore, 401 retry, header with profile, address search, nearby restaurants, menu page.

## Next (M4 screens)
1. api/addresses.ts, api/cart.ts, api/orders.ts
2. Cart context (item count in the header)
3. Addresses page (list, add via address search, set default, delete)
4. "Add to cart" on the menu page (409 CART_OTHER_RESTAURANT → ask to clear the cart)
5. Cart page (items, fee, total, min order, deliveryError, choose address)
6. Checkout: Idempotency-Key per attempt (reuse it on retry), expectedTotalMinor; handle PRICE_CHANGED,
   RESTAURANT_CLOSED, ITEM_UNAVAILABLE, MIN_ORDER_NOT_MET, ADDRESS_OUT_OF_RANGE
7. Order page + orders list