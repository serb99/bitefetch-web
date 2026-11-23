import { useState, type FormEvent } from 'react';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { getStripe } from '../payments/stripe';
import { formatPrice } from '../utils/formatPrice';

interface PaymentFormProps {
    clientSecret: string;
    totalMinor: number;
    currency: string;
    // Stripe accepted the card. The order is NOT placed yet: the page waits for the webhook (by polling).
    onSubmitted: () => void;
}

// The outer part: the Stripe provider for this one PaymentIntent.
// The parent gives it key={clientSecret}
export function PaymentForm(props: PaymentFormProps){
    const stripePromise = getStripe();
    if (!stripePromise) {
        return <p role="alert">Payments are not configured.</p>;
    }
    return (
        <Elements stripe={stripePromise} options={{ clientSecret: props.clientSecret }}>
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
        <form onSubmit={(event) => void handleSubmit(event)}>
            <PaymentElement />
            <button type="submit" disabled={!stripe || !elements || paying}>
                {paying ? 'Paying...' : `Pay ${formatPrice(totalMinor, currency)}`}
            </button>
            {error && <p role="alert">{error}</p>}
        </form>
    );
}