import { useEffect, useRef, useState } from 'react';
import { BrowserOpenURL } from '../../wailsjs/runtime';
import { GetBuildInfo } from '../../wailsjs/go/main/App';
import CopyButton from './detail/CopyButton';
import { supportDiagnostics, BuildIdentity } from '../utils/supportDiagnostics';

export default function FeedbackModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [build, setBuild] = useState<BuildIdentity | null>(null);
  const diagnostics = supportDiagnostics(build);
  useEffect(() => {
    const invoker = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    close.current?.focus();
    GetBuildInfo().then(setBuild).catch(() => setBuild(null));
    return () => {
      (invoker?.isConnected ? invoker : document.querySelector<HTMLElement>('main'))?.focus();
    };
  }, []);
  return <dialog ref={dialog} className="modal" aria-modal="true" aria-label="Support and feedback" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="modal-box">
      <h2 className="text-lg font-semibold">Support and feedback</h2>
      <p className="py-3">MIDIScout does not collect analytics. Nothing from this panel is sent automatically.</p>
      <a className="link" href="https://github.com/yonkolevel/midiscout/issues" target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); BrowserOpenURL(event.currentTarget.href); }}>Open support issues on GitHub</a>
      <p className="text-sm mt-2">Opens your browser and requires internet. Review anything you choose to share; GitHub issues are public.</p>
      <h3 className="font-medium mt-5" id="local-diagnostics-heading">Local diagnostics preview</h3>
      <pre aria-labelledby="local-diagnostics-heading" className="text-sm whitespace-pre-wrap my-3">{diagnostics}</pre>
      <p className="text-sm mb-3">Only build and platform information is copied. Device names, MIDI messages and profiles are not included. You can copy this while offline and share it later.</p>
      <CopyButton value={diagnostics} subject="local diagnostics" />
      <div className="modal-action"><button ref={close} className="btn" onClick={onClose}>Close support</button></div>
    </div>
  </dialog>;
}
