# BiteFetch Web

```bash
npm install
npm run dev
```

Create `.env` (git-ignored) with the Stripe **publishable** key, from the same Stripe sandbox as the API:

```
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_...
```

Restart `npm run dev` after changing `.env` (Vite reads it only at start). Open the app through nginx: http://localhost:8080.
Full setup (API, nginx, Stripe CLI): see `bitefetch-api/README.md`.
