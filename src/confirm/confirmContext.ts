import { createContext, type ReactNode } from 'react';

// The app's own confirm dialog instead of window.confirm (which the browser draws and we cannot style).
export interface ConfirmOptions {
    title: string;
    message?: ReactNode;
    confirmLabel?: string;     // default "OK"
    cancelLabel?: string;      // default "Cancel"
    // danger: a red confirm button and the focus starts on Cancel (Enter does not delete by accident)
    tone?: 'default' | 'danger';
    icon?: string;             // an emoji in the badge; default ❓ (⚠️ for danger)
}

// Resolves true for the confirm button, false for Cancel, Escape or a click outside
export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export const ConfirmContext = createContext<ConfirmFn | null>(null);
