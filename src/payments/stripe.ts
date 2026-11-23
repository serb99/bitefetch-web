import { loadStripe, type Stripe } from '@stripe/stripe-js';

let stripePromise: Promise<Stripe | null> | null = null;

export function getStripe(): Promise<Stripe | null> | null {
    const key = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;

    if (!key || (!import.meta.env.PROD && !key.startsWith('pk_test_'))) {
        console.error('VITE_STRIPE_PUBLISHABLE_KEY is missing or is not a pk_test_ key');
        return null;
    }
    if (!stripePromise) {
        stripePromise = loadStripe(key);
    }
    return stripePromise;
}