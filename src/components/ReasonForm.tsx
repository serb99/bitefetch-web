import { useState, type FormEvent } from 'react';
import type { ReasonBody } from '../api/ownerOrders';
import './ReasonForm.css';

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
        <form onSubmit={handleSubmit} className="reason-form">
            <fieldset disabled={busy} className="reason-fieldset">
                <legend className="reason-title">{title}</legend>
                {/* real radios, visually hidden; the chips are their labels (focus shown via :has) */}
                <div className="reason-chips">
                    {reasons.map((r) => (
                        <label key={r.value} className="reason-chip">
                            <input
                                type="radio"
                                name="reasonCode"
                                value={r.value}
                                checked={reasonCode === r.value}
                                onChange={() => setReasonCode(r.value)}
                            />
                            {r.label}
                        </label>
                    ))}
                </div>
                {showSoldOut && (
                    <fieldset className="reason-soldout">
                        <legend>Mark sold out <small>(hidden from the menu until you turn it back on)</small></legend>
                        {soldOutChoices.map((c) => (
                            <label key={c.menuItemId} className="reason-check">
                                <input
                                    type="checkbox"
                                    checked={soldOut.has(c.menuItemId)}
                                    onChange={() => toggle(c.menuItemId)}
                                />
                                <span className="reason-box" aria-hidden="true">✓</span>
                                {c.name}
                            </label>
                        ))}
                    </fieldset>
                )}
                <label className="reason-note">
                    Note <small>{reasonCode === 'other' ? '(required)' : '(optional)'}</small>
                    <textarea value={note} maxLength={NOTE_MAX} rows={2} onChange={(e) => setNote(e.target.value)} />
                </label>
                {error && <p className="reason-error" role="alert">{error}</p>}
                <div className="reason-buttons">
                    <button type="submit" className="reason-submit">{submitLabel}</button>
                    <button type="button" className="reason-back" onClick={onClose}>Back</button>
                </div>
            </fieldset>
        </form>
    );
}
