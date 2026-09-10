import { useEffect, useId, useRef } from 'react';

interface ConfirmCaptureDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  disabled?: boolean;
  pending?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmCaptureDialog({ title, description, confirmLabel, disabled, pending, error, onConfirm, onCancel }: ConfirmCaptureDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const invoker = document.activeElement as HTMLElement | null;
    dialogRef.current?.showModal();
    cancelRef.current?.focus();
    return () => {
      // Deletion can remove the invoking row/button; return to the workspace then.
      const target = invoker?.isConnected ? invoker : document.querySelector<HTMLElement>('main');
      const collapsedMenu = target?.closest('details:not([open])');
      (collapsedMenu?.querySelector('summary') ?? target)?.focus();
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="modal" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); if (!pending) onCancel(); }}>
      <div className="modal-box">
        <h2 id={titleId} className="font-semibold text-lg">{title}</h2>
        <p id={descriptionId} className="py-4">{description}</p>
        {error && <p role="alert" className="text-error">{error}</p>}
        {pending && <p role="status">Working…</p>}
        <div className="modal-action">
          <button ref={cancelRef} disabled={pending} className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn btn-error" disabled={disabled || pending} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
