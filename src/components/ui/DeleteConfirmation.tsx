'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppModal } from './AppModal';

type ConfirmDelete = (message: string) => Promise<boolean>;
const DeleteContext = createContext<ConfirmDelete | null>(null);

export function useConfirmDelete() {
    const confirm = useContext(DeleteContext);
    if (!confirm) throw new Error('Missing DeleteConfirmationProvider');
    return confirm;
}

export function DeleteConfirmationProvider({ children }: { children: ReactNode }) {
    const [message, setMessage] = useState('');
    const resolve = useRef<((confirmed: boolean) => void) | null>(null);
    const confirm = useCallback<ConfirmDelete>(text => new Promise<boolean>(finish => {
        if (resolve.current) return finish(false);
        resolve.current = finish;
        setMessage(text);
    }), []);

    useEffect(() => () => { resolve.current?.(false); }, []);

    function finish(accepted: boolean) {
        resolve.current?.(accepted);
        resolve.current = null;
        setMessage('');
    }

    return (
        <DeleteContext.Provider value={confirm}>
            {children}
            {message && (
                <AppModal title="Confirmar exclusão" size="compact" destructive
                    onClose={() => finish(false)} confirmLabel="Excluir" onConfirm={() => finish(true)}>
                    <p>{message}</p>
                </AppModal>
            )}
        </DeleteContext.Provider>
    );
}
