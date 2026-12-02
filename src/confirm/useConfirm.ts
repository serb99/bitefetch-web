import { useContext } from 'react';
import { ConfirmContext, type ConfirmFn } from './confirmContext';

// const confirm = useConfirm();  if (!(await confirm({ title: 'Delete it?' }))) return;
export function useConfirm(): ConfirmFn {
    const ctx = useContext(ConfirmContext);
    if (!ctx) {
        throw new Error('useConfirm must be used inside <ConfirmProvider>');
    }
    return ctx;
}
