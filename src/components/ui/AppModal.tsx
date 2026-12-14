'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type FormEventHandler, type ReactNode } from 'react';
import './AppModal.css';

type ModalProps = {
    title: string;
    description?: string;
    children: ReactNode;
    onClose: () => void;
    onSubmit?: FormEventHandler<HTMLFormElement>;
    noValidate?: boolean;
    busy?: boolean;
    size?: 'compact' | 'standard' | 'wide' | 'table';
    confirmLabel?: ReactNode;
    onConfirm?: () => void;
    cancelLabel?: string;
    actions?: ReactNode;
    destructive?: boolean;
    autoFocusInput?: boolean;
};

export function AppModal({
    title, description, children, onClose, onSubmit, noValidate, busy = false,
    size = 'standard', confirmLabel, onConfirm, cancelLabel = 'Cancelar', actions,
    destructive = false, autoFocusInput = false,
}: ModalProps) {
    const previousFocus = useRef<HTMLElement | null>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const content = (
        <>
            <div className="app-modal-body">{children}</div>
            {(actions || confirmLabel) && (
                <footer className="app-modal-actions">
                    {actions}
                    {confirmLabel && <>
                        <Dialog.Close type="button" disabled={busy}>{cancelLabel}</Dialog.Close>
                        <button type={onSubmit ? 'submit' : 'button'} disabled={busy} onClick={onConfirm}
                            className={destructive ? 'modal-danger' : 'modal-primary'}>
                            {confirmLabel}
                        </button>
                    </>}
                </footer>
            )}
        </>
    );

    return (
        <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
            <Dialog.Portal>
                <Dialog.Overlay className="app-modal-overlay" />
                <Dialog.Content
                    className="app-modal" data-size={size} aria-busy={busy}
                    {...(!description && { 'aria-describedby': undefined })}
                    onOpenAutoFocus={event => {
                        previousFocus.current = document.activeElement as HTMLElement | null;
                        event.preventDefault();
                        const input = autoFocusInput && heading.current?.closest('.app-modal')?.querySelector('input');
                        (input || heading.current)?.focus({ preventScroll: true });
                    }}
                    onCloseAutoFocus={event => {
                        event.preventDefault();
                        previousFocus.current?.focus({ preventScroll: true });
                    }}
                >
                    <header className="app-modal-header">
                        <div>
                            <Dialog.Title ref={heading} tabIndex={-1}>{title}</Dialog.Title>
                            {description && <Dialog.Description>{description}</Dialog.Description>}
                        </div>
                        <Dialog.Close type="button" aria-label="Fechar" disabled={busy}><X size={18} /></Dialog.Close>
                    </header>
                    {onSubmit ? <form onSubmit={onSubmit} noValidate={noValidate}>{content}</form> : content}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
