import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ConfirmContext, type ConfirmOptions } from './confirmContext';
import './ConfirmDialog.css';

interface Request {
    id: number;
    options: ConfirmOptions;
    resolve: (answer: boolean) => void;
}

// One dialog for the whole app. Questions asked while one is open wait in a queue and show one after the other.
export function ConfirmProvider({ children }: { children: ReactNode }) {
    const [queue, setQueue] = useState<Request[]>([]);
    const nextId = useRef(0);

    const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
        const id = ++nextId.current;
        setQueue((q) => [...q, { id, options, resolve }]);
    }), []);

    const current = queue[0];
    function answer(value: boolean) {
        if (!current) return;
        current.resolve(value);
        setQueue((q) => q.filter((r) => r.id !== current.id));
    }

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {/* key: every question mounts a fresh dialog (its own focus, its own pop-in) */}
            {current && <ConfirmDialog key={current.id} options={current.options} onAnswer={answer} />}
        </ConfirmContext.Provider>
    );
}

// The native <dialog> opened with showModal(): the browser keeps the focus inside it, makes the page behind it
// inert, puts it above everything (sticky header, the Leaflet map) and turns Escape into a 'cancel' event.
function ConfirmDialog({ options, onAnswer }: { options: ConfirmOptions; onAnswer: (value: boolean) => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    const cancelRef = useRef<HTMLButtonElement>(null);
    const okRef = useRef<HTMLButtonElement>(null);
    const danger = options.tone === 'danger';

    useEffect(() => {
        const dialog = ref.current;
        if (dialog && !dialog.open) dialog.showModal();   // StrictMode runs this twice: open only once
        // After showModal (it moves the focus to the first button itself, so React's autoFocus would be undone):
        // danger starts on Cancel, so Enter never confirms a delete by accident
        (danger ? cancelRef : okRef).current?.focus();
        return () => {
            if (dialog?.open) dialog.close();
        };
    }, [danger]);

    return (
        <dialog
            ref={ref}
            className={`confirm-dialog${danger ? ' confirm-dialog--danger' : ''}`}
            aria-labelledby="confirm-title"
            aria-describedby={options.message ? 'confirm-message' : undefined}
            onCancel={(e) => {
                e.preventDefault();   // Escape: we close it ourselves, with the answer
                onAnswer(false);
            }}
            onClick={(e) => {
                // a click on the backdrop lands on the <dialog> itself; clicks inside land on the card
                if (e.target === e.currentTarget) onAnswer(false);
            }}
        >
            <div className="confirm-card">
                <div className="confirm-badge" aria-hidden="true">{options.icon ?? (danger ? '⚠️' : '❓')}</div>
                <h2 id="confirm-title">{options.title}</h2>
                {options.message && <p id="confirm-message" className="confirm-message">{options.message}</p>}
                <div className="confirm-buttons">
                    <button type="button" ref={cancelRef} className="confirm-btn confirm-btn--cancel" onClick={() => onAnswer(false)}>
                        {options.cancelLabel ?? 'Cancel'}
                    </button>
                    <button type="button" ref={okRef} className="confirm-btn confirm-btn--ok" onClick={() => onAnswer(true)}>
                        {options.confirmLabel ?? 'OK'}
                    </button>
                </div>
            </div>
        </dialog>
    );
}
