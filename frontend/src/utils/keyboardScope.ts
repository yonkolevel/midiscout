// Native editing, controls, composition and dialogs always own their keyboard events.
export function blocksStreamKeyboard(event: {
  target: EventTarget | null;
  defaultPrevented: boolean;
  isComposing: boolean;
  keyCode?: number;
}): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return true;
  if (document.querySelector('dialog[open], [aria-modal="true"]')) return true;
  const target = event.target instanceof Element ? event.target : null;
  return !!target?.closest('input, textarea, select, button, a[href], [role="button"], [role="dialog"], [role="alertdialog"], [contenteditable]:not([contenteditable="false"])');
}
