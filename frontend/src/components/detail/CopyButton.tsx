import { useState } from 'react';

interface CopyButtonProps {
  value: string;
  subject: string;
}

interface CopyRequest extends CopyButtonProps {
  id: symbol;
  status: 'pending' | 'success' | 'failure';
}

export default function CopyButton({ value, subject }: CopyButtonProps) {
  const [request, setRequest] = useState<CopyRequest | null>(null);
  // Reset feedback, not the focused control, when its live value changes.
  if (request && (request.value !== value || request.subject !== subject)) {
    setRequest(null);
  }
  const copy = async () => {
    if (request?.status === 'pending') return;
    const invoked: CopyRequest = { id: Symbol(), value, subject, status: 'pending' };
    setRequest(invoked);
    try {
      await navigator.clipboard.writeText(invoked.value);
      setRequest((current) => current?.id === invoked.id ? { ...current, status: 'success' } : current);
    } catch {
      setRequest((current) => current?.id === invoked.id ? { ...current, status: 'failure' } : current);
    }
  };
  return <span className="inline-flex items-center gap-2 ml-2">
    <button type="button" className="btn btn-xs btn-ghost" onClick={copy} aria-disabled={request?.status === 'pending'}>Copy {subject}</button>
    {request?.status === 'pending' && <span role="status" className="text-xs">Copying {subject}…</span>}
    {request?.status === 'success' && <span role="status" className="text-xs">Copied {subject}</span>}
    {request?.status === 'failure' && <span role="alert" className="text-xs text-error">Could not copy {subject}. Try again.</span>}
  </span>;
}
