import { useState } from 'react';
import type { BoardOrder, CancelReason, ReasonBody, RejectBody, RejectReason } from '../api/ownerOrders';
import { ReasonForm, type ReasonOption, type SoldOutChoice } from './ReasonForm';
import { formatPrice } from '../utils/formatPrice';

const REJECT_REASONS: ReasonOption<RejectReason>[] = [
    { value: 'out_of_stock', label: 'Out of stock' },
    { value: 'too_busy', label: 'Too busy' },
    { value: 'closing_soon', label: 'Closing soon' },
    { value: 'other', label: 'Other' },
];

const CANCEL_REASONS: ReasonOption<CancelReason>[] = [
    { value: 'out_of_stock', label: 'Out of stock' },
    { value: 'kitchen_issue', label: 'Kitchen issue' },
    { value: 'too_busy', label: 'Too busy' },
    { value: 'other', label: 'Other' },
];

// The API accepts 10-60 in steps of 5. '' = let the API use the restaurant default.
const PREP_OPTIONS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

const time = new Intl.DateTimeFormat('ro-RO', { timeStyle: 'short' });

// 125 s → "2:05". Negative values are shown by the caller as "late by".
function mmss(totalS: number): string {
    const s = Math.max(0, Math.floor(totalS));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function secondsUntil(iso: string | null, now: number): number | null {
    return iso === null ? null : (new Date(iso).getTime() - now) / 1000;
}

// The line under the order code: what the kitchen has to watch for this status.
function Timing({ order, now }: { order: BoardOrder; now: number }) {
    if (order.status === 'placed') {
        const left = secondsUntil(order.acceptDeadline, now);
        if (left === null) return null;
        // The API drops past-deadline orders from the board on the next poll
        return <p>{left > 0 ? <>Answer within <strong>{mmss(left)}</strong></> : 'Time is up'}</p>;
    }
    if (order.status === 'accepted') {
        const left = secondsUntil(order.estimatedReadyAt, now);
        if (left === null) return null;
        return (
            <p>
                Ready at {time.format(new Date(order.estimatedReadyAt!))}{' '}
                {left >= 0 ? `(${mmss(left)} left)` : <strong>(late by {mmss(-left)})</strong>}
            </p>
        );
    }
    const waiting = secondsUntil(order.readyAt, now);
    if (waiting === null) return null;
    return <p>Waiting for the courier for {mmss(-waiting)}</p>;
}

type OpenForm = 'reject' | 'cancel' | 'cancel-request' | null;

interface Props {
    order: BoardOrder;
    now: number;
    busy: boolean;
    // Each returns true when the API said yes, so the card can close its form
    onAccept: (prepMinutes?: number) => Promise<boolean>;
    onReject: (body: RejectBody) => Promise<boolean>;
    onReady: () => Promise<boolean>;
    onCancel: (body: ReasonBody<CancelReason>) => Promise<boolean>;
    onCancelRequest: (body: ReasonBody<CancelReason>) => Promise<boolean>;
}

// The dishes reject can mark sold out: one per menu item (an order may list the same dish twice),
// none for a dish deleted since the order
function soldOutChoices(order: BoardOrder): SoldOutChoice[] {
    const byId = new Map<string, SoldOutChoice>();
    for (const item of order.items) {
        if (item.menuItemId !== null && !byId.has(item.menuItemId)) {
            byId.set(item.menuItemId, { menuItemId: item.menuItemId, name: item.name });
        }
    }
    return [...byId.values()];
}

export function OwnerOrderCard({ order, now, busy, onAccept, onReject, onReady, onCancel, onCancelRequest }: Props) {
    const [form, setForm] = useState<OpenForm>(null);
    const [prep, setPrep] = useState('');

    // Close the form only on success: after an error the owner may want to try again
    async function submit(action: Promise<boolean>) {
        if (await action) setForm(null);
    }

    return (
        <article style={{ border: '1px solid #ccc', padding: '0.5rem', marginBottom: '0.5rem' }}>
            <header>
                <strong>{order.orderCode}</strong> · {formatPrice(order.subtotalMinor, order.currency)} · placed{' '}
                {time.format(new Date(order.placedAt))}
            </header>
            <Timing order={order} now={now} />
            <ul>
                {order.items.map((item, i) => (
                    // Items have no id in the board answer; the order of the list never changes
                    <li key={i}>{item.quantity} × {item.name}</li>
                ))}
            </ul>

            {form === null && order.status === 'placed' && (
                <div>
                    <label>
                        Prep time{' '}
                        <select value={prep} onChange={(e) => setPrep(e.target.value)} disabled={busy}>
                            <option value="">Default</option>
                            {PREP_OPTIONS.map((m) => <option key={m} value={m}>{m} min</option>)}
                        </select>
                    </label>{' '}
                    <button type="button" disabled={busy} onClick={() => void onAccept(prep ? Number(prep) : undefined)}>
                        Accept
                    </button>{' '}
                    <button type="button" disabled={busy} onClick={() => setForm('reject')}>Reject</button>
                </div>
            )}

            {form === null && order.status === 'accepted' && (
                <div>
                    <button type="button" disabled={busy} onClick={() => void onReady()}>Ready for pickup</button>{' '}
                    <button type="button" disabled={busy} onClick={() => setForm('cancel')}>Cancel order</button>
                </div>
            )}

            {form === null && order.status === 'ready_for_pickup' && (
                order.cancelRequestPending
                    ?<p>Cancellation requested, waiting for the admin.</p>
                    : <button type="button" disabled={busy} onClick={() => setForm('cancel-request')}>Ask to cancel</button>
            )}

            {form === 'reject' && (
                <ReasonForm
                    title="Reject the order"
                    reasons={REJECT_REASONS}
                    submitLabel="Reject"
                    busy={busy}
                    soldOutChoices={soldOutChoices(order)}
                    onSubmit={(body) => void submit(onReject(body))}
                    onClose={() => setForm(null)}
                />
            )}
            {form === 'cancel' && (
                <ReasonForm
                    title="Cancel the order"
                    reasons={CANCEL_REASONS}
                    submitLabel="Cancel order"
                    busy={busy}
                    onSubmit={(body) => void submit(onCancel(body))}
                    onClose={() => setForm(null)}
                />
            )}
            {form === 'cancel-request' && (
                <ReasonForm
                    title="Ask the admin to cancel (the food is already ready)"
                    reasons={CANCEL_REASONS}
                    submitLabel="Send request"
                    busy={busy}
                    onSubmit={(body) => void submit(onCancelRequest(body))}
                    onClose={() => setForm(null)}
                />
            )}
        </article>
    );
}
