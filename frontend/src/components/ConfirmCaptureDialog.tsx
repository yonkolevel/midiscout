import { useEffect, useId, useRef } from 'react';

interface ConfirmCaptureDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmCaptureDialog({ title, description, confirmLabel, disabled, onConfirm, onCancel }: ConfirmCaptureDialogProps) {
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
      target?.focus();
    };
  }, []);

  return (
    <dialog ref={dialogRef} className="modal" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <div className="modal-box">
        <h2 id={titleId} className="font-semibold text-lg">{title}</h2>
        <p id={descriptionId} className="py-4">{description}</p>
        <div className="modal-action">
          <button ref={cancelRef} className="btn" onClick={onCancel}>Cancel</button>
          <button className="btn btn-error" disabled={disabled} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
