import { useEffect, useRef } from 'react';
import { Appearance } from '../hooks/useAppearance';

interface WorkspaceDialogProps {
  page: 'preferences' | 'about';
  appearance: Appearance;
  changeAppearance: (appearance: Appearance) => void;
  appearanceError: string;
  sidebarCollapsed: boolean;
  onSidebarCollapsedChange: (collapsed: boolean) => void;
  onClose: () => void;
}

export default function WorkspaceDialog({ page, appearance, changeAppearance, appearanceError, sidebarCollapsed, onSidebarCollapsedChange, onClose }: WorkspaceDialogProps) {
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
      {page === 'preferences' ? <>
        <div className="py-4">
          <label className="flex flex-wrap items-center gap-3">Appearance
            <select className="select select-bordered" value={appearance} onChange={(event) => changeAppearance(event.target.value as Appearance)}>
              <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
            </select>
          </label>
          <p className="text-sm mt-2">System follows your device’s light or dark appearance.</p>
          {appearanceError && <div role="alert" className="text-sm text-error mt-2">{appearanceError}
            <button className="btn btn-sm mt-2" onClick={() => changeAppearance(appearance)}>Retry saving appearance</button>
          </div>}
        </div>
        <fieldset className="py-4">
        <legend className="font-medium">Workspace</legend>
        <label className="flex items-center gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={sidebarCollapsed} onChange={(event) => onSidebarCollapsedChange(event.target.checked)} />Collapse sidebar</label>
        <p className="text-sm mt-2">Workspace preferences are saved on this device.</p>
      </fieldset></> : <p className="py-4">MIDIScout monitors MIDI messages and emulates controls using saved device profiles.</p>}
      <div className="modal-action"><button ref={close} className="btn" onClick={onClose}>Close {page === 'preferences' ? 'Preferences' : 'About'}</button></div>
    </div>
  </dialog>;
}
