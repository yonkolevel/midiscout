import { useEffect } from 'react';
import { EventsOn } from '../../wailsjs/runtime';

export type DesktopCommand = 'preferences' | 'about' | 'capture' | 'events' | 'messages' | 'follow' | 'export';
export type DesktopActions = Partial<Record<DesktopCommand, () => void>>;

// Menu requests use the same available actions as the toolbar. Native editing
// and modal ownership take precedence over commands that mutate the workspace.
export default function DesktopCommands({ actions }: { actions: DesktopActions }) {
  useEffect(() => {
    const run = (command: DesktopCommand) => {
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (command !== 'preferences' && command !== 'about' && document.activeElement?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      actions[command]?.();
    };
    const cancel = EventsOn('desktop_command', run);
    const keydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ',' && !event.isComposing && !event.defaultPrevented) {
        event.preventDefault(); run('preferences');
      }
    };
    window.addEventListener('keydown', keydown);
    return () => { cancel(); window.removeEventListener('keydown', keydown); };
  }, [actions]);
  return null;
}
