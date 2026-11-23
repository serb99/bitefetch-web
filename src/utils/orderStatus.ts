import type { OrderStatus } from '../api/orders';
// What the customer reads for each status (the API sends the database value).
export const STATUS_TEXT: Record<OrderStatus, string> = {
    pending_payment: 'Waiting for payment',
    placed: 'Sent to the restaurant',
    accepted: 'Being prepared',
    ready_for_pickup: 'Ready, waiting for the courier',
    picked_up: 'On the way',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    rejected: 'Rejected by the restaurant',
    expired: 'Expired (not paid in time)',
};
// Why an order ended, as the customer reads it. Unknown reasons fall back to the status text.
export const CANCEL_REASON_TEXT: Record<string, string> = {
    payment_window: 'Not paid in time.',
    too_many_attempts: 'Too many declined cards.',
    abandoned_checkout: 'You cancelled the payment.',
};