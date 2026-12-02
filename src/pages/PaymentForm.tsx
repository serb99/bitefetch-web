import { useState, type FormEvent } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import type { Appearance } from '@stripe/stripe-js';
import { getStripe } from '../payments/stripe';
import { formatPrice } from '../utils/formatPrice';

interface PaymentFormProps {
    clientSecret: string;
    totalMinor: number;
    currency: string;
    // Stripe accepted the card. The order is NOT placed yet: the page waits for the webhook (by polling).
    onSubmitted: () => void;
}

// The card fields live in Stripe's own iframe: our CSS cannot reach them. Stripe's Appearance API styles them instead,
// in the app's cartoon look (ink outline + offset shadow, Baloo 2, red focus). Colours copied from the CSS on purpose:
// CSS variables do not cross into the iframe.
const INK = '#3a1a12';
const appearance: Appearance = {
    theme: 'stripe',
    variables: {
        colorPrimary: '#e02f3c',
        colorText: INK,
        colorTextSecondary: '#6b4a3f',
        colorBackground: '#ffffff',
        colorDanger: '#b81f2b',
        fontFamily: "'Baloo 2', system-ui, sans-serif",
        fontSizeBase: '16px',
        fontWeightNormal: '600',
        borderRadius: '12px',
        spacingUnit: '4px',
    },
    rules: {
        '.Label': { fontWeight: '700', color: INK },
        '.Input': { border: `3px solid ${INK}`, boxShadow: `3px 3px 0 ${INK}`, padding: '10px 12px' },
        '.Input:focus': { border: `3px solid ${INK}`, boxShadow: '3px 3px 0 #e02f3c', outline: 'none' },
        '.Input--invalid': { border: '3px solid #b81f2b', boxShadow: '3px 3px 0 #b81f2b' },
        '.Tab': { border: `3px solid ${INK}`, boxShadow: `3px 3px 0 ${INK}` },
        '.Tab--selected': { backgroundColor: '#ffcb45', border: `3px solid ${INK}`, color: INK },
        '.Error': { fontWeight: '700' },
    },
};
// the font the iframe should load (the page's own fonts do not reach into it either)
const fonts = [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;600;700;800&display=swap' }];

// The outer part: the Stripe provider for this one PaymentIntent.
// The parent gives it key={clientSecret}
export function PaymentForm(props: PaymentFormProps){
    const stripePromise = getStripe();
    if (!stripePromise) {
        return <p className="pay-alert" role="alert">Payments are not configured.</p>;
    }
    return (
        <Elements stripe={stripePromise} options={{ clientSecret: props.clientSecret, appearance, fonts }}>
            <PayForm {...props} />
        </Elements>
    );
}

function PayForm({ totalMinor, currency, onSubmitted }: PaymentFormProps) {
    const stripe = useStripe();       // null until Stripe.js has loaded
    const elements = useElements();   // null until Stripe.js has loaded
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!stripe || !elements || paying) {
            return;
        }
        setPaying(true);
        setError(null);

        const result = await stripe.confirmPayment({
            elements,
            confirmParams: { return_url: window.location.href },   // only used if a redirect is unavoidable
            redirect: 'if_required',
        });

        if (result.error) {
             const forCustomer = result.error.type === 'card_error' || result.error.type === 'validation_error';
             setError(forCustomer && result.error.message
                ? result.error.message
                : 'The payment could not be completed. Try again in a moment.');
             setPaying(false);
             return;
        }
        onSubmitted();
    }

    return (
        <form className="pay-form" onSubmit={(event) => void handleSubmit(event)}>
            <PaymentElement />
            {error && <p className="pay-alert" role="alert">{error}</p>}
            <button type="submit" className="pay-btn" disabled={!stripe || !elements || paying}>
                {paying ? 'Paying...' : `Pay ${formatPrice(totalMinor, currency)}`}
            </button>
            <p className="pay-secure"><span aria-hidden="true">🔒</span> Card details go straight to Stripe, never to BiteFetch.</p>
        </form>
    );
}