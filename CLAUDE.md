# bitefetch-web

React frontend for BiteFetch. The API is in the sibling repo `bitefetch-api` (read its CLAUDE.md for endpoints and error codes).
Workflow rules (give code piece by piece to paste it, no git, no test runs) are in the workspace CLAUDE.md one level up.

## Stack
Vite, React, TypeScript, react-router-dom. No UI library. Every page has the cartoon styling (plain CSS per file, see the styled-page sections below).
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
- realtime/ (M10a): events.ts (COPY of bitefetch-api/src/realtime/events.ts, keep in step), socket.ts (one socket.io-client
  per tab: path /api/socket.io, transports ['websocket'], auth is a function so every (re)connect sends the current token;
  connect_error ACCESS_TOKEN_EXPIRED or disconnect 'io server disconnect' (token expiry timer / suspension) → refreshAccessToken
  from api/http.ts, then connect; INTERNAL_ERROR → retry in 5 s; other refusals stay offline), RealtimeProvider (inside
  AuthProvider: starts/stops the socket with the logged-in user, `connected` in context), useRealtime.ts
  (useRealtimeConnected, useSocketEvent(event, handler): one listener, always the newest handler; useWatchOrder(orderId, enabled):
  order.watch with a 5 s ack timeout, again after every reconnect, order.unwatch on cleanup, true once confirmed).
  Pages poll slowly while live and fall back to the old fast polls when not: OrderPage (watch while not final, order.updated →
  reload, becoming live → reload, poll 30 s / 3 s), LiveTracking (courier.position patches the marker without a request,
  order.updated → reload tracking, poll 30 s / 3 s), OwnerBoardPage (order.new / order.updated → load, poll 30 s / 5 s).
  Not yet checked in the browser.
- Chat (M10b, 2026-11-27): api/chat.ts (Conversation, ChatMessage, start order/support chat, messages afterSeq, send with
  clientMsgId, markRead, resolve), components/ChatPanel (render with key={conversationId}; keeps messages sorted by seq,
  each seq once; fetchNewer always asks afterSeq = the last CONTIGUOUS seq it loaded (never jumps to its own sent seq, so a
  message the other side wrote at the same moment is not skipped), one fetch at a time + one more if called meanwhile;
  chat.message for this chat → fetchNewer, chat.updated → reload, reconnect → both; marks read the newest shown seq;
  send keeps the same clientMsgId for a retry after no answer, a new one after a 4xx or a changed text; Enter sends,
  Shift+Enter new line; staff get "Mark resolved" with seenSeq = the newest seq shown, 409 NEW_MESSAGES → fetch + notice;
  read-only notice when not writable), pages/ChatsPage (/chats and /chats/:id: inbox + the open chat; customers get
  "Contact support"; reloads on chat events and reconnect), components/ChatsButton (header, everyone but couriers, unread
  total), OrderPage ChatWithRestaurant (any status but pending_payment; CHAT_NOT_AVAILABLE shows the API's message).
  Not yet checked in the browser.
- utils/: polyline.ts (decodePolyline, precision 5, copy of the API script's), formatPrice.ts (Intl.NumberFormat, money comes as integer minor units), orderStatus.ts (status labels, CANCEL_REASON_TEXT)

## Conventions
- Money: integer minor units from the API (EUR cents); format only when displaying.
- Ids are strings (bigint on the API side).
- Stale responses: effects use a `cancelled` flag in cleanup.
- Address search runs on submit, not while typing (Nominatim: 1 req/s, no autocomplete).
- CSS is GLOBAL (Vite loads every imported .css for the whole app once a page imported it): give each file its own class
  prefix (home-, menu-, login-, cart- for CartPage with cart-cta for its buttons, add- for AddToCartButton) and never reuse a
  name another file defines. 2026-11-27 bug: CartPage defined .cart-btn, the header Cart button's class; after visiting the
  cart its `border: 3px solid var(--ink)` (--ink undefined in the header) made the button lose border and shadow.
  Check: list the class selectors of every .css file and look for a name in two files.
- API errors arrive as { error: { code, message, details? } }; check how http.ts exposes them before using `code`.

## Done
Login + session restore, 401 retry, header with profile, address search, nearby restaurants, menu page.
M4 screens: addresses, add to cart, cart, checkout, order page, orders list.
M5: payment on the order page (Stripe Payment Element, decline message, attempts left, countdown, Cancel, polling until placed).
M7b (2026-11-23): live courier map on the order page (CourierMap, LiveTracking). Not yet checked in the browser.
M9b web (2026-11-26): CartPage shows a Courier / Robot radio only when cart.robotDelivery is set (choice falls back to
human while no robot is offered) and sends that mode's total (totalMinor or robotTotalMinor); PlaceOrderButton takes
deliveryMode (a changed mode = new Idempotency-Key) and handles ROBOTS_UNAVAILABLE; OrderPage says "Robot delivery" and
"Robot R1 ... meet it at the door"; CourierMap has robot and robot_car badges. Not yet checked in the browser.

## Next
1. Check M7b in the browser with `npm run simulate:courier` (DoD in the tracker), after the owner board below exists.
   Also unchecked so far: the delivery celebration and the logo getaway animation.
2. M6 owner board: built 2026-11-25 (incl. sold-out on reject and cancelRequestPending), not yet checked in the browser.

## Finishing pass (2026-11-27, written by Claude Code; not checked in the browser)
- Account lifecycle: api/account.ts reapply, deleteAccountWithPassword, deleteMyAccount. pages/AccountPages: ReapplyPage
  (/reapply: email + password, optional vehicle for couriers, everything else kept from the last application; the admin's
  reason from router state) and DeleteAccountPage (/account/delete: logged in → password only (DELETE /me), then logout;
  not logged in → email + password; a confirm checkbox). Login: a rejected account shows the admin's reason + "Send your
  application again"; rejected or pending_approval get "Delete my account". Header: "Account" link (not for admins).
- Admin order detail: OrderChatReadOnly (GET /admin/orders/:id/chat on a click / "Reload", never on a timer: every read is
  one audit row).
- components/RoleGate: the same loading / "Log in" link / wrong-role states for the admin, courier and owner pages
  (before: a logged-out visitor got "Only admins can open this page" with no login link).
- Home: owners, couriers and admins are redirected to their own pages (the old "Order food for everyone" note is gone).

## Menu images (2026-11-27, with the API's OSM import)
- public/menu-images/: 16 generic SVGs drawn in the logo palette (pizza, burger, fries, soup, salad, pasta, kebab, sandwich,
  sushi, noodles, chicken, fish, grill, dessert, coffee, drink), served at /menu-images/<name>.svg. The API's
  `npm run osm:import` puts these paths in menu_items.image_url (generated menus + a guess for existing items); the names
  must match MENU_IMAGES in bitefetch-api/scripts/osm/lib/menuTemplates.ts (a unit test there checks the files exist).
- RestaurantPage shows item.imageUrl as a 48 px decorative image (alt="") before the dish name. Not checked in the browser.

## Last unstyled pages (2026-12-13): every page is styled now (no plain <main> left)
- CourierPage.tsx + CourierPage.css (prefix cour-; courier- is CourierMap.css's) on .cartoon-page via frame(): "Courier" +
  subtitle, Live / "Reconnecting" pill, RoleBadge on the right; an action's problem as a sticky red bar with OK. Grid (one
  column under 860 px: status, work, location): work column = offer card (pink band "🔔 New offer" + ⏱ timer pill, red and
  pulsing at OFFER_URGENT_S 10 s; restaurant + 📍 address, dashed stat chips, green ✓ Accept, reason select (own ▾) + cream
  Decline) or order card (yellow band "Go to the restaurant" / green band "On the way to the customer" + code; two legs as
  steps 1 pick up / 2 deliver; items as a receipt; green "🛍️ I picked it up" / "🏠 Delivered" + white map-link pill;
  "⚠️ Report a problem" quiet link → dashed form, red "Send to support") or a dashed idle card (waiting dots / 😴 offline);
  right: status card (light, "You are online/offline", vehicle chip from VEHICLE, offline reason as a sticky note, wide
  green Go online / cream Go offline) and location card (3 mode tiles, real radios hidden; test lat / lng; jump pills;
  "Last position" + fresh / too old pill). Loading / load error in a small card. Logic unchanged.
- components/RoleGate + RoleGate.css (prefix gate-): the three states as a small card on .cartoon-page: bouncing dots
  "Loading...", 🔒 "Log in first" + red Log in (NEW: passes { from: pathname }, so Login returns to the page), 🚧 "Not your
  page" + Home. Shows in front of the owner, courier and admin pages.
- AccountPages ResetPasswordPage + ReapplyPage in the acct- card: reset = incomplete link (🔗, red "Ask for a new link"),
  form (🔑, PasswordInput = show / hide inside the field, Saving... busy state (new)), done (🎉, red Log in). Reapply = 🔁,
  the admin's reason as a yellow sticky quote, kept / at most 3 facts, email + PasswordInput, vehicle as 4 tiles (Keep /
  bike / scooter / car; real radios hidden; same values as the old select), red "Send again", "Delete my account instead"
  quiet link; done = 📨 + the 3-step list (application N of MAX sent / admin reviews / log in).
- OrderPage LiveTracking: order-track card: round icon (🍳 to the restaurant, 🛵 to you, 🤖 robot), "Heading to the
  restaurant" / "On the way to you" + the old sentence, green pinging "Live" pill or grey "Signal lost" when the position is
  stale; the robot "meet it outside" text as a yellow sticky note; then the map. No courier yet: one card with 🔎 and
  bouncing dots. Not checked in the browser.

## Owner menu (2026-11-27, tenth styled page)
- OwnerPages.tsx MenuEditor + OwnerMenuPage.css (prefix omenu-; menu- is the customer menu's) on .cartoon-page:
  "Your menu" + subtitle, stat chips (on the menu / sold out today / removed); chain menus get a yellow sticky note; errors
  in a sticky red box. Dishes grouped per category (groupByCategory: API order, no category last as "Other dishes") with
  the yellow marker h2; each section one card, one row per dish: image_url on a round plate (🍽️ without one), name +
  2-line description, red price, "Available / Sold out" switch (a real checkbox with role=switch, drawn track + knob,
  disabled for removed dishes), Remove (red text) / "↩ Put back". Sold out = pink row + name struck through; removed =
  grey row, faded, "Removed" tag. "➕ Add a dish" card: name / price / category (+ the existing categories as "Same as:" chips under the fields, yellow when picked, a click again clears; no datalist: its popup cannot be styled) /
  description, red "Add dish". api/owner.ts OwnerMenuItem got image_url (the API already sent it). Logic unchanged.
  Not checked in the browser.
- /owner/restaurant (RestaurantSettings, same file) + OwnerRestaurantPage.css (prefix orest-): header card (name, 📍
  address, state badge 🟢 Taking orders / ⏸️ Paused until hh:mm / 🔴 Closed, from is_open + paused_until); green "✓ saved"
  line / sticky red problem; grid (one column under 820 px): left "Taking orders" card (thick left edge in the state's
  colour, a hint per state, green Open / cream Close (red text) / yellow Pause 30 min / green End the pause) + "Details"
  (phone + red Save); right "Opening hours" card: OpeningHoursEditor styled under .orest-page (legend visually hidden,
  striped day rows, red checkboxes, time inputs, grey "closed" pill) + full-width red "Save the hours". Logic unchanged.

## Admin shell + applications (2026-11-27, twelfth styled page)
- AdminPages.tsx + AdminPages.css. adm- = the shell and shared pieces: AdminShell on .cartoon-page ("Admin" + a tab bar
  card; NavLink aria-current = yellow pressed tab; "💬 Support chats"), adm-btn (white; --go green, --red, --danger cream
  with red text), ReasonAction (closed: adm-btn, red text only with the new `danger` prop: Reject, Suspend, Delete, Cancel
  the order; open: reason input (autoFocus, "at least 3 characters") + red confirm + Cancel), Problem → adm-problem,
  adm-head / adm-count / adm-segment (segmented filter) / adm-empty for every list page to reuse.
- AdminApplications (apps-): the status select became a segmented ⏳ Waiting / ✓ Approved / ✕ Rejected filter (same
  setStatus); count; cards in a grid: 🍳 / 🛵 icon, name, email · phone, tilted role pill; owners: the restaurant in a dashed
  box (red + "⚠️ Already has an owner" when claimed); couriers: vehicle with emoji (VEHICLE); meta chips: applied, attempt
  N of MAX_ATTEMPTS 3 (yellow at the last one), account status; pending: green "✓ Approve" + Reject; decided: green / red
  stamp with the date and the reason. Empty Waiting: "🎉 All caught up!".
- Every other admin page, same file and CSS (2026-11-27). Shared: Pill (value → `human()` = underscores to spaces, colour
  from TONE: good / info / warn / bad / muted; the keys are the API's enum values: user_status, application_status,
  order status, payment_status, dispatch_state, cancel_request_status, conversation_status, courier availability; unknown
  values are grey), adm-filters (card with adm-input + adm-select with own ▾ + red Search), adm-table-card / adm-table
  (yellow uppercase head, dashed rows, scrolls sideways on phones), adm-card, adm-sub, adm-code, adm-money, adm-quote,
  adm-back, adm-row-actions.
  Users: filters, table (name + vehicle / 🏪 restaurants, role chip, status pill + reason, Suspend / Reactivate (green) /
  Delete); deleted rows faded. Orders: filters (ORDER_STATUSES), table with status / payment / dispatch pills, red total,
  "⚠️ N open" incidents. Order detail: "← All orders", head card (code + tilted status pill, restaurant + total, facts grid
  payment / dispatch + round / courier / customer, timeline of the set times, ended reason), a grid of cards: Actions
  (green "🔁 Search couriers again" / "💳 Retry the payment capture"; "Nothing to do" when ended), Incidents, Cancel
  requests (red Approve, white Reject); OrderChatReadOnly as a card (read-only tag, audit note, customer left / restaurant
  right bubbles, system lines). Incidents: segmented Open / Resolved / All, cards (yellow left edge while open, order link
  or 🏪 restaurant, details quote, green resolved stamp or Resolve). Cancel requests: cards with the reason + note, "Approve
  (cancel)" red / "Reject (keep the order)". Settings: one card of rows (key code, description, last change; number input
  right-aligned with its min – max; red Save only when changed; the row turns yellow while changed; 🔒 when not
  editable). Fleet: "● N online" chip, "🤖 Hide robots" pill toggle (real checkbox hidden), the map with a shadow, table
  (FLEET_VEHICLE emoji, order code + status pill / yellow offer pill / green "free", position fresh green or red stale).
  Logic unchanged everywhere. Not checked in the browser.

## Addresses page (2026-11-27, eleventh styled page)
- AddressesPage.tsx + AddressesPage.css (prefix addr-; add- is AddToCartButton's) on .cartoon-page via frame(): "My
  addresses" + "Where should we bring your food?" + "N / 10 saved" chip; saved addresses as cards in a grid (⭐ round pin
  + yellow tint + tilted "Default" tag for the default, 📍 otherwise; label, street / details / city; small "⭐ Make
  default" and "Delete" (red text) pills); empty = dashed 🏠 box; "➕ Add an address" card: red 📍 Use my location, a
  dashed "or type it in" divider, the search row + results as 📍 choice buttons; step 2 = green "✓ Found: ..." chip,
  hint, fields in a 2-column grid (autoComplete address-line1 / line2 / level2), red Save + "Choose another"; the limit
  and the location note as yellow sticky notes. UseMyLocation and AddressSearch (no classes) are styled only inside
  .addr-locate / .addr-search. Logic unchanged. Not checked in the browser.

## Confirm dialog (2026-11-27): no window.confirm any more
- confirm/: confirmContext.ts (ConfirmOptions { title, message?, confirmLabel?, cancelLabel?, tone 'default' | 'danger',
  icon? }), useConfirm.ts, ConfirmProvider.tsx (in main.tsx inside CartProvider, around App) + ConfirmDialog.css (prefix
  confirm-). `const confirm = useConfirm(); if (!(await confirm({ title: ... }))) return;` → Promise<boolean>. One native
  <dialog> opened with showModal (focus trapped, page inert, top layer above the header and Leaflet; Escape = 'cancel'
  event → false, backdrop click → false, focus goes back to the button that asked); questions asked meanwhile wait in a
  queue; key per question. Focus starts on Cancel for danger (Enter never deletes by accident), on OK otherwise; set in
  the effect AFTER showModal (React's autoFocus would be undone by it). Cartoon card with an emoji badge on its top edge,
  pop-in + blurred ink backdrop (none with reduced motion); danger = red confirm button, default = yellow.
- Used by: PaymentSection + OrderPage CustomerCancel (🧾 Cancel this order? / Keep it), CartPage empty the cart,
  AddressesPage delete address, RepeatOrderButton replace the cart, RestaurantPage AddToCartButton start a new cart.
  Do not add window.confirm / alert again. Not checked in the browser.

## Kitchen board (2026-11-27, ninth styled page)
- OwnerBoardPage.tsx + OwnerBoardPage.css (prefix board-) on .cartoon-page: "Kitchen board" + subtitle with RoleBadge
  on the right; a Live pill (green pinging dot) or "Reconnecting, checking every 5 s" from useRealtimeConnected; load
  problems as a red box; an action's notice as a sticky red bar with OK. Three column cards with a coloured head band
  (🔔 New red, 🍳 Preparing yellow, 🛍️ Ready green), count bubble, a friendly empty text per column (COLUMNS.icon/empty);
  one column under 960 px. Loading / logged out (Log in with { from }) / wrong role in a small card.
- OwnerOrderCard.tsx + .css (prefix kcard-): white ticket; code, red subtotal, "placed hh:mm"; Timing as a ⏱ pill:
  calm yellow, urgent red + pulsing (under URGENT_S 60 s to answer, or late), wait blue (ready, courier on the way);
  dishes as a receipt (qty chip); actions under a dashed line: prep-time select (own ▾ arrow), green "✓ Accept" /
  "🛍️ Ready for pickup" + cream "Reject" / "Cancel order" (red text); "Ask to cancel" quiet; pending request = yellow
  note. The busy card fades (aria-busy).
- ReasonForm.tsx + .css (prefix reason-, only used by OwnerOrderCard): reasons as chips (real radios hidden, :has), sold-out
  checkboxes with drawn boxes in a dashed box, note textarea, red submit + Back. Logic unchanged everywhere. Not checked
  in the browser.

## Chats page (2026-11-27, eighth styled page)
- ChatsPage.tsx + ChatsPage.css (prefix chats-, plural) on .cartoon-page: "Chats" + a subtitle per role, customers get a
  red "🛟 Contact support" pill; grid inbox (340 px, sticky) | open chat. Inbox rows: round icon (🛟 support, 🍳 restaurant,
  🙂 customer for owners), name, "Order BF-…" / "Help with anything" + Resolved / Closed tag, time, red unread count;
  the open chat is yellow (aria-current). Nothing open: dashed "Pick a chat" box. Under 800 px one side at a time
  (.is-open when /chats/:id) and a "← All chats" pill. Loading / logged out (Log in with { from }) / courier in a small card.
- ChatPanel.tsx + ChatPanel.css (prefix chat-, singular; only used on this page): yellow header (icon, name, order code,
  Open / Resolved / Closed badge), resolved / closed banners, bubbles (mine yellow right, theirs white left, flat corner
  on the speaker's side, sender · time under them; system lines as grey pills), composer = textarea + red Send (flat grey
  while empty) + hint line with the counter (red near 2000) + green "✓ Mark resolved" for staff. NEW behaviour: the list
  scrolls to the newest message on the first load and when one arrives, only if the reader is within 60 px of the bottom.
  Data logic unchanged. Not checked in the browser.
- Header.css: the user chip is no longer a paper note (no ruled lines / tilt / outline / shadow): a flat yellow pill.

## Delete account page (2026-11-27, seventh styled page)
- AccountPages.tsx DeleteAccountPage + AccountPages.css (prefix acct-; only this page of the file is styled, the card
  follows the login page) on .cartoon-page via a frame() helper: 🗑️ badge on the card's top edge, "Delete my account" +
  "Sorry to see you go."; a "what happens" list (✕ removed / ✓ kept without your name / ! not while an order runs);
  email (visitors only) + password with show / hide; the confirm checkbox as a tile (real checkbox visually hidden, drawn
  box, pink when ticked, focus via :has); red "Delete my account" ("Deleting..."), flat and grey until ticked; "No, keep my
  account" ghost pill (→ / when logged in, /login otherwise). Done: 👋 badge (waves twice) + red "Home". Logic unchanged.
  Not checked in the browser.
- ActivatePage (/activate) in the same card (accountCard() helper, acct- classes): incomplete link (🔗, Back to log in),
  activating (📬 + three bouncing dots, role=status), confirmed customer (🎉 pops in, red "Log in"), confirmed owner /
  courier (⏳ + a 3-step list: ✓ email confirmed, 2 admin review (now), 3 log in; "Home"), broken link (⌛, email field +
  red "Send a new link"; after sending the form becomes a green "a new link is on its way" box). Logic unchanged.
- ForgotPasswordPage (/forgot-password) in the same card: 🔑 badge, "No worries..." subtitle, email + red "Send the reset
  link" ("Sending...", new busy state), problem box, "Back to log in". Sent: 📬 "Check your email" with the address, spam
  hint, "Send it again" (back to the form, email kept) and red
  "Back to log in". ResetPasswordPage and ReapplyPage: styled 2026-12-13 (see "Last unstyled pages").

## Signup page (2026-11-27, sixth styled page)
- SignupPage.tsx + SignupPage.css (prefix signup-; the card follows the login page): mascot, "Join BiteFetch" + "Order,
  cook or deliver: pick your side."; account type = three tiles (KINDS: 🍟 / 🍳 / 🛵, real radios visually hidden, focus via
  :has); owners and couriers see "An admin reviews your application after you confirm your email."; owners: RestaurantPicker
  as a section card (segmented "Find it on the map / Type it in" switch, search row, results as rounded buttons, the chosen
  place as a green "✓ chosen" chip with Change) and the hours in a section card; "Your details" with autoComplete name /
  email / new-password / tel, show / hide password, couriers pick the vehicle from three tiles (VEHICLES) instead of a
  select; red "Create account"; "Already have an account? Log in". Done state: "📬 Check your email" card, "Send the link
  again" ghost pill, red "Go to log in". Logic unchanged.
- components/OpeningHoursEditor got class hooks (hours, hours-row (+ is-closed), hours-day, hours-times, hours-closed); they
  are styled ONLY under .signup-page (OwnerPages uses the editor too and is not styled yet). AddressSearch inside "Type it
  in" is styled through .signup-manual. Not checked in the browser.

## Order page + payment (2026-11-27, fifth styled page)
- OrderPage.tsx + OrderPage.css (prefix order-, singular: orders- is the header button's), on .cartoon-page via a frame()
  helper: "← All orders" pill; header card (Order BF-XXXXX, a status badge coloured per status, from <restaurant> · placed);
  one `summary` card for every status (qty× name price rows, subtotal / delivery · km / total, 📍 delivery address).
  pending_payment: grid summary | PaymentSection. Other statuses: one column = EndedNote (grey card, reason + "released",
  the restaurant's note as a blockquote), OrderActions (one card: STATUS_HINT line per status, the no-courier note as a
  yellow sticky note, 💬 Chat with the restaurant (white pill) + Cancel order (cream pill, red text; only while canCancel),
  "You can cancel until the restaurant accepts it." while placed), then LiveTracking (styled 2026-12-13) / celebration,
  then the summary. Ended orders (FINAL_STATUSES): RepeatOrderButton sits FIRST in the OrderActions row, wrapped in
  .order-repeat and styled from OrderPage.css (red pill with a 🔁 ::before, error in a red box, "added, except ..." in a
  yellow box); the component itself has no classes (OrdersPage styles it through .olist-repeat). Logic unchanged (CustomerCancel lost its own no-courier text: it is in OrderActions now).
- PaymentSection.tsx + PaymentSection.css (prefix pay-): card with "Payment" + ⏱ mm:ss timer pill (role=timer, tabular
  digits, red and pulsing in the last 60 s), "Card declined: … · N attempts left" box, spinner while loading / confirming,
  Stripe form, "Cancel order" as a quiet text button under it.
- PaymentForm.tsx: Stripe Elements `appearance` (theme stripe + ink outline / offset shadow / red focus / Baloo 2 via
  `fonts` cssSrc) styles the card fields inside Stripe's iframe (our CSS and CSS variables cannot reach it); red full-width
  "Pay €x" pill and "🔒 Card details go straight to Stripe, never to BiteFetch." Not checked in the browser (pay with 4242…).

## Header: current page (2026-11-27)
- Every header link is a NavLink (Header, CartButton, OrdersButton, ChatsButton; the brand logo stays a Link). NavLink sets
  aria-current="page" on the link of the open page (prefix match: /orders also on /orders/42, /admin on /admin/...), and
  Header.css styles `.header-btn[aria-current='page']` (also :hover / :active): yellow #ffcb45, transparent border, no
  shadow, no lift: "pressed in". All other buttons keep their normal look, whatever the cart holds. Not checked in the browser.

## Cart page (2026-11-27, fourth styled page)
- CartPage.tsx + CartPage.css (scoped under .cart-page, on .cartoon-page; a `frame()` helper wraps every state). Title +
  "from <restaurant> →" pill back to the menu; grid items | 340 px summary (one column under 800 px, minmax(0, 1fr) and
  min-width: 0 so a long address cannot widen it). Items card: name + "€x each" (+ "not available right now", name struck
  through), − qty + stepper pill, red line total, ✕ remove (aria-label per item), "Empty the cart" text button. Summary
  (sticky under the header): address select (appearance: none + own ▾ data-URI arrow, outline, shadow, hover; inside
  @supports (appearance: base-select) the open list is styled too: ::picker(select) cream card, option:checked yellow,
  wrapping text; browsers without it keep the OS list), "Manage addresses", courier / robot as two tiles (real radios, visually hidden,
  focus outline via :has), subtotal / delivery (the chosen mode's fee) / total, blockers as a yellow sticky note, then
  PlaceOrderButton (styled from outside through .cart-order, its markup untouched). Empty cart: mascot card + "Find a
  restaurant"; visitors: card + "Log in" with { from: '/cart' }. Logic unchanged. Cart lines have no image (the cart API
  does not return imageUrl). Not checked in the browser.

## Login page (2026-11-27, third styled page)
- Login.tsx + Login.css (scoped under .login-page, on .cartoon-page): one centred card; the header Logo (72, runs on hover)
  in a white circle sitting on the card's top edge; "Welcome back!" + "Log in and let us do the fetching."; fields with
  autoComplete username / current-password; show / hide password button inside the field (aria-pressed, aria-label);
  problems in a red box with the follow-ups (resend link, reapply, delete) as small pills; full-width red "Log in" pill
  ("Logging in..."); "Forgot your password?" link; "New here? Create an account" ghost pill. Logic unchanged (problemFor,
  returnPath). Not checked in the browser.

## Restaurant menu page (2026-11-27, second styled page)
- index.css `.cartoon-page`: the shared canvas of the styled pages (doodle pattern + cream-to-yellow gradient, Baloo 2, ink,
  page padding); Home and RestaurantPage use it, their own CSS only adds layout.
- RestaurantPage + RestaurantPage.css (scoped under .menu-page): "← All restaurants" ghost pill; header card (name, 📍
  address, "Open now" / "Closed right now" badge; visitors get a big red "Log in to order →" pill with router state
  { from: pathname }, and Login.tsx returnPath() sends them back there after logging in (only "/..." paths, never "//..."
  or a full URL: no open redirect; default "/"); category chips = plain #menu-section-N
  anchors (sections have scroll-margin-top for the sticky header); one h2 per category (the category names were not shown
  before) with a yellow marker underline; dishes as cards in a 2-column grid (1 on phones): image on a round plate, name,
  red price, description, the existing Add button at the bottom; sold out = greyed card + tilted "Sold out" stamp. No
  folded corner here. Customers: the card is not clickable, only Add is (AddToCartButton logic unchanged). Visitors (open
  restaurant, dish available): the whole card is a Link to /login with { from } (lift / squish like the buttons) showing a
  red "+ Log in to add" pill where Add would be; aria-label = name, price, "log in to order". Sold out / closed: never a link.
- Home remembers the delivery choice (place + note) in sessionStorage 'bitefetch.home.choice' = { owner, choice }, owner =
  'user:<id>' or 'visitor': "← All restaurants" / Back show the same restaurants. DeliveryPicker (panel + results) mounts
  only after the session check, keyed by owner, and reads the choice lazily (no setState in an effect). A choice is used only
  by its owner, plus a visitor's choice carries over to the account that logs in (same tab); never account → visitor or
  account → other account. Bad / old storage content is ignored. The restored choice beats the default saved address.
  Not checked in the browser.

## Home page (2026-11-27)
- Location: only on the "Use my location" button, for everyone (the developer tried an automatic prompt on page open the
  same day and dropped it: never ask before the visitor wants it). Nothing is listed before an address or the button.
- Home keeps place + note in one `choice` state (a new pick replaces both); the customer's default address only fills an
  empty choice (pickIfEmpty), a typed / picked address always wins.
- No "Logged in as ..." / Log out block on Home any more: components/AuthStatus was deleted (the header shows the user and
  has Log in / Log out).
- First styled page (the styling pass starts here): pages/Home.css, everything scoped under `.home` because AddressSearch and
  UseMyLocation are shared with unstyled pages (signup, addresses). Background = public/home-pattern.svg (faint food
  doodles, 240 px tile) over a cream-to-yellow gradient; hero = the header's Logo (size 112) in a near-white circle that clips (the fries stand out),
  running its getaway on a loop while hovered (the developer tried a flipping box and an eating mascot the same day and
  kept this one) + "The home of
  virtual food, right at your fingertips." + "Relax and take a bite. We do the fetching."; panel "Where should we bring it?"
  (saved addresses, red 📍 Use my location, "or type it in", search); restaurants as a card grid. Buttons copy the header's
  squishy pill (ink border, offset shadow, lift on hover, squish on click; no motion with prefers-reduced-motion).
- Restaurant cards (NearbyRestaurants, only used on Home): the whole card is the Link (one big tap target, still a link so
  "open in new tab" works); dog-eared bottom-right corner: --fold (@property, so it animates; inherited by ::after) is 20px
  at rest, 64px on hover / keyboard focus, back to 20px when pressed. clip-path really cuts the corner off the card and its
  shadow (the page shows through), ::after draws the turned flap (yellow back, ink crease and edges).
