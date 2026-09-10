import { useEffect, useRef } from 'react';

interface WorkspaceDialogProps {
  page: 'preferences' | 'about';
  sidebarCollapsed: boolean;
  onSidebarCollapsedChange: (collapsed: boolean) => void;
  onClose: () => void;
}

export default function WorkspaceDialog({ page, sidebarCollapsed, onSidebarCollapsedChange, onClose }: WorkspaceDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const title = page === 'preferences' ? 'Preferences' : 'About MIDIScout';
  useEffect(() => {
    const invoker = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    close.current?.focus();
    return () => {
      const target = invoker?.isConnected ? invoker : document.querySelector<HTMLElement>('main');
      (target?.closest('details:not([open])')?.querySelector('summary') ?? target)?.focus();
    };
  }, []);
  return <dialog ref={dialog} className="modal" aria-modal="true" aria-label={title} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="modal-box">
      <h2 className="text-lg font-semibold">{title}</h2>
      {page === 'preferences' ? <fieldset className="py-4">
        <legend className="font-medium">Workspace</legend>
        <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={sidebarCollapsed} onChange={(event) => onSidebarCollapsedChange(event.target.checked)} />Collapse sidebar</label>
        <p className="text-sm mt-2">Workspace preferences are saved on this device.</p>
      </fieldset> : <p className="py-4">MIDIScout monitors MIDI messages and emulates controls using saved device profiles.</p>}
      <div className="modal-action"><button ref={close} className="btn" onClick={onClose}>Close {page === 'preferences' ? 'Preferences' : 'About'}</button></div>
    </div>
  </dialog>;
}
