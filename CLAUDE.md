# bitefetch-web

React frontend for BiteFetch. The API is in the sibling repo `bitefetch-api` (read its CLAUDE.md for endpoints and error codes).
Workflow rules (give code piece by piece to paste it, no git, no test runs) are in the workspace CLAUDE.md one level up.

## Stack
Vite, React, TypeScript, react-router-dom. No UI library. Styling is minimal on purpose; a styling pass comes later (maybe v0).
Dev server on 127.0.0.1:5173 (strictPort), opened through nginx at http://localhost:8080. There is no API base URL env var:
`api/http.ts` always calls the relative path `/api${path}`, and nginx strips `/api` and forwards to the API on port 3000.

## Structure (src/)
- api/: http.ts (fetch wrapper, Bearer token, 401 → refresh once and retry, except /sessions paths), auth.ts (login, getMe, Me), catalog.ts (address search, nearby restaurants, menu), addresses.ts, cart.ts, orders.ts (createOrder takes the Idempotency-Key from the caller and returns CreatedOrder = Order + clientSecret; getOrderPayment, cancelOrder; getOrderTracking and getOrderRoute with LatLng, Leg, VehicleType, OrderTracking, Route, OrderRoute), ownerOrders.ts (owner board: getBoard, acceptOrder, rejectOrder, markReady, cancelOrder, requestCancellation; actions return only { id, status } because the board refetches)
- payments/stripe.ts: getStripe() loads Stripe.js once, lazily (VITE_STRIPE_PUBLISHABLE_KEY in .env, pk_test_ only in dev; null → "Payments are not configured")
- auth/: AuthProvider.tsx, authContext.ts (userId, token, profile, login/logout, session restore via refresh)
- cart/: CartProvider.tsx, cartContext.ts, useCart.ts (one cart for the app, stored with its userId, latestRequest counter so an old response never overwrites a newer one)
- components/: DeliveredCelebration + .css (on OrderPage when delivered: "Order completed!" card; only when the page saw the change to delivered live it goes full screen (portal into body, z-index 1000): a 2.6 s SVG scene (fry dips in ketchup, two bites with crumbs), the message pops in, fades out at 4.2 s for 0.6 s, then OrderPage navigates to Home (push, so Back shows the order with the plain card); a click or Escape skips; FADE_START_S/FADE_S in the TSX must match the CSS), Header, Logo (SVG mascot animated per frame in JS; on hover a 2.8 s loop: wind-up with spinning legs and dust, zip off right, smoke cloud, the bitten fry hangs then drops, skid back in; respects prefers-reduced-motion), CartButton and OrdersButton (cartoon links with CSS), AddressSearch, NearbyRestaurants (radius 5 km), PlaceOrderButton (checkout: same key after an unknown outcome, new key after a 4xx or a changed total; passes the clientSecret to the order page in router state), PaymentSection (while pending_payment: gets the clientSecret, time left, attempts left, Cancel), CourierMap + CourierMap.css (react-leaflet@5, OSM tiles; cartoon divIcon badges built once at module load: restaurant chef hat, home, courier per vehicle, grey when stale; the badge is an inner div because Leaflet moves the outer one with a transform; road = ink line under a blue line (#1e88e5; yellow was hard to see on the map), hex colours because SVG attributes ignore var(); `bounds` read only at creation so polls never move the view)
- components/: RepeatOrderButton (finished orders on OrderPage and OrdersPage; web only, no reorder endpoint: asks before
  replacing a non-empty cart, clear() keeps the address, one PUT /cart/items per dish at today's prices; unavailable or
  deleted dishes are skipped and named, else straight to /cart; the list loads the order on click), RoleBadge + .css (cartoon staff ID card on a clip for owner / courier / admin: SVG icon, role title, name,
  one colour per role, swings on hover unless reduced motion; nothing for customers; on OwnerBoardPage and Home. The
  header note shows only the name), OwnerOrderCard (one board order: countdown per status, Accept with prep time / Reject, Ready / Cancel, Ask to cancel), ReasonForm (generic reason radio + note, note required for "other"; optional sold-out checkboxes shown only for out_of_stock, sent as unavailableItemIds only while shown)
- pages/: Home (an owner is redirected to /owner/orders), OwnerBoardPage (/owner/orders: polls every 5 s, three columns, one action at a time, reload after every action, latestRequest counter so an old poll never overwrites a newer reload; "cancel requested" comes from the board's cancelRequestPending), RestaurantPage (/restaurants/:id, cartoon "Add"), AddressesPage (/addresses), CartPage (/cart), OrderPage (/orders/:id: CustomerCancel while placed (T9) or accepted/ready with dispatchState no_courier (T18), 409 ORDER_NOT_CANCELLABLE shows the API's message; EndedNote for cancelled/expired/rejected: CANCEL_REASON_TEXT + cancelNote (not for admin_cancelled) + "released" when voided; polls every 3 s until a final status (FINAL_STATUSES); LiveTracking for accepted/ready_for_pickup/picked_up polls /tracking and asks /route when the leg changes or 15 s after a null route, draws the route only if its leg matches; a late pending_payment answer never undoes a later state, refreshes the cart when the order ends), OrdersPage (/orders, Load more with `before`), PaymentForm.tsx (Stripe Elements + Payment Element + confirmPayment; lives in pages/ but is a component)
- utils/: polyline.ts (decodePolyline, precision 5, copy of the API script's), formatPrice.ts (Intl.NumberFormat, money comes as integer minor units), orderStatus.ts (status labels, CANCEL_REASON_TEXT)

## Conventions
- Money: integer minor units from the API (EUR cents); format only when displaying.
- Ids are strings (bigint on the API side).
- Stale responses: effects use a `cancelled` flag in cleanup.
- Address search runs on submit, not while typing (Nominatim: 1 req/s, no autocomplete).
- API errors arrive as { error: { code, message, details? } }; check how http.ts exposes them before using `code`.

## Done
Login + session restore, 401 retry, header with profile, address search, nearby restaurants, menu page.
M4 screens: addresses, add to cart, cart, checkout, order page, orders list.
M5: payment on the order page (Stripe Payment Element, decline message, attempts left, countdown, Cancel, polling until placed).
M7b (2026-11-23): live courier map on the order page (CourierMap, LiveTracking). Not yet checked in the browser.

## Next
1. Check M7b in the browser with `npm run simulate:courier` (DoD in the tracker), after the owner board below exists.
   Also unchecked so far: the delivery celebration and the logo getaway animation.
2. M6 owner board: built 2026-11-25 (incl. sold-out on reject and cancelRequestPending), not yet checked in the browser.