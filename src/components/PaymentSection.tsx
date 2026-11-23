import { useEffect, useState } from 'react';
import { ApiError } from '../api/http';
import { cancelOrder, getOrderPayment, type Order } from '../api/orders';
import { PaymentForm } from '../pages/PaymentForm';

interface PaymentSectionProps {
    order: Order;                            // an order in pending_payment
    initialClientSecret: string | null;      // from checkout; null after a reload or if Stripe was down
    onOrderChange: (order: Order) => void;   // the server answered with a new version of the order
    onRefresh: () => void;                   // the order changed on the server: load it again now
}

export function PaymentSection({ order, initialClientSecret, onOrderChange, onRefresh }: PaymentSectionProps) {
    const [clientSecret, setClientSecret] = useState(initialClientSecret);
    const [secretError, setSecretError] = useState<string | null>(null);
    const [secretTry, setSecretTry] = useState(0);  
    const [submitted, setSubmitted] = useState(false);    // Stripe accepted the card, waiting for the webhook
    const [cancelling, setCancelling] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);

    // No secret yet: ask the API (it creates the PaymentIntent the first time, returns the same one after).
    useEffect(() => {
        if (clientSecret) {
            return;
        }
        let cancelled = false;
        getOrderPayment(order.id)
            .then((data) => {
                if (!cancelled) setClientSecret(data.clientSecret);
            })
            .catch((err) => {
                if (cancelled) return;
                if (err instanceof ApiError && err.code === 'ORDER_NOT_PAYABLE') {
                    onRefresh();   // paid, expired or cancelled meanwhile: the parent shows the new status
                    return;
                }
                setSecretError('The payment service is not available right now.');
            });
        return () => {
            cancelled = true;
        };
    }, [order.id, clientSecret, secretTry, onRefresh]);

    function retrySecret() {
        setSecretError(null);
        setSecretTry((n) => n + 1);
    }

    async function handleCancel(){
        if (!window.confirm('Cancel this order? Your items go back to the cart.')) {
            return;
        }
        setCancelling(true);
        setCancelError(null);
        try {
            onOrderChange(await cancelOrder(order.id));
        } catch (err) {
            if (err instanceof ApiError && err.code === 'ORDER_NOT_CANCELLABLE') {
                onRefresh();   // it was paid or ended a moment ago: show what really happened
                return;
            }
            setCancelError('Could not cancel the order, try again.');
        } finally {
            setCancelling(false);
        }
    }

    const attemptsLeft = order.maxPaymentAttempts - order.paymentAttempts;

    return (
        <section>
            <h2>Payment</h2>
            <p>Time left to pay: <TimeLeft expiresAt={order.paymentExpiresAt} /></p>

            {order.paymentAttempts > 0 && (
                <p>
                    Last attempt declined: {order.lastPaymentError ?? 'the payment failed'}.{' '}
                    {attemptsLeft} {attemptsLeft === 1 ? 'attempt' : 'attempts'} left.
                </p>
            )}

            {submitted ? (
                <p>Confirming your payment... this takes a few seconds.</p>
            ) : secretError ? (
                <p role="alert">
                    {secretError} <button type="button" onClick={retrySecret}>Try again</button>
                </p>
            ) : clientSecret ? (
                <PaymentForm
                    key={clientSecret}
                    clientSecret={clientSecret}
                    totalMinor={order.totalMinor}
                    currency={order.currency}
                    onSubmitted={() => setSubmitted(true)}
                />
            ) : (
                <p>Loading the payment form...</p>
            )}

            <button type="button" onClick={() => void handleCancel()} disabled={cancelling || submitted}>
                {cancelling ? 'Cancelling...' : 'Cancel order'}
            </button>
            {cancelError && <p role="alert">{cancelError}</p>}
        </section>
    );
}

// mm:ss until the payment window closes.
function TimeLeft({ expiresAt }: { expiresAt: string }) {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    const seconds = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
    if (seconds === 0) {
        return <>time is up, closing the order...</>;
    }
    const minutes = Math.floor(seconds / 60);
    return <>{minutes}:{String(seconds % 60).padStart(2, '0')}</>;
}