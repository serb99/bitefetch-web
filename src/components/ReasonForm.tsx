import { useState, type FormEvent } from 'react';
import type { ReasonBody } from '../api/ownerOrders';

export interface ReasonOption<R extends string> {
    value: R;
    label: string;
}

// A dish the owner can mark as sold out (reject only)
export interface SoldOutChoice {
    menuItemId: string;
    name: string;
}

export type ReasonFormResult<R extends string> = ReasonBody<R> & { unavailableItemIds?: string[] };

interface Props<R extends string> {
    title: string;
    reasons: ReasonOption<R>[];
    submitLabel: string;
    busy: boolean;
    // Shown only while the reason is out_of_stock. Left out (cancel forms): no checkboxes.
    soldOutChoices?: SoldOutChoice[];
    onSubmit: (body: ReasonFormResult<R>) => void;
    onClose: () => void;
}

const NOTE_MAX = 500;   // the API's limit (ownerOrderSchema)

// One form for reject, cancel and cancel-request: a reason, and a note that is required only for "other".
// The API checks the same rule; checking it here first saves a round trip and a VALIDATION_ERROR.
export function ReasonForm<R extends string>({ title, reasons, submitLabel, busy, soldOutChoices, onSubmit, onClose }: Props<R>) {
    const [reasonCode, setReasonCode] = useState<R>(reasons[0].value);
    const [note, setNote] = useState('');
    const [soldOut, setSoldOut] = useState<Set<string>>(new Set());
    const [error, setError] = useState<string | null>(null);

    const showSoldOut = reasonCode === 'out_of_stock' && soldOutChoices !== undefined && soldOutChoices.length > 0;

    function toggle(id: string) {
        setSoldOut((current) => {
            const next = new Set(current);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        const trimmed = note.trim();
        if (reasonCode === 'other' && !trimmed) {
            setError('Write a note when the reason is "Other"');
            return;
        }
        setError(null);
        // An empty note is left out, not sent as "". Ticked dishes count only if the boxes are still shown:
        // ticking one and then switching the reason to "Too busy" must not mark it sold out.
        const body: ReasonFormResult<R> = trimmed ? { reasonCode, note: trimmed } : { reasonCode };
        if (showSoldOut && soldOut.size > 0) {
            body.unavailableItemIds = [...soldOut];
        }
        onSubmit(body);
    }

    return (
        <form onSubmit={handleSubmit}>
            <fieldset disabled={busy}>
                <legend>{title}</legend>
                {reasons.map((r) => (
                    <label key={r.value} style={{ display: 'block' }}>
                        <input
                            type="radio"
                            name="reasonCode"
                            value={r.value}
                            checked={reasonCode === r.value}
                            onChange={() => setReasonCode(r.value)}
                        />{' '}
                        {r.label}
                    </label>
                ))}
                {showSoldOut && (
                    <fieldset>
                        <legend>Sold out (hidden from the menu until you turn it back on)</legend>
                        {soldOutChoices.map((c) => (
                            <label key={c.menuItemId} style={{ display: 'block' }}>
                                <input
                                    type="checkbox"
                                    checked={soldOut.has(c.menuItemId)}
                                    onChange={() => toggle(c.menuItemId)}
                                />{' '}
                                {c.name}
                            </label>
                        ))}
                    </fieldset>
                )}
                <label style={{ display: 'block' }}>
                    Note {reasonCode === 'other' ? '(required)' : '(optional)'}
                    <br />
                    <textarea value={note} maxLength={NOTE_MAX} rows={2} onChange={(e) => setNote(e.target.value)} />
                </label>
                {error && <p role="alert">{error}</p>}
                <button type="submit">{submitLabel}</button>{' '}
                <button type="button" onClick={onClose}>Back</button>
            </fieldset>
        </form>
    );
}
