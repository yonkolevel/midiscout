import { useCallback, useState, useEffect, useRef } from 'react';
import { ExportScope, RetainedExportScope } from '../utils/exportScope';
import TrashFill from './icons/TrashFill';
import Export from './icons/Export';
import ChevronDown from './icons/ChevronDown';
import StatusIndicator from './toolbar/StatusIndicator';
import { ViewMode } from '../types/events';
import { AppMode } from '../types/profiles';

interface IToolbarProps {
  groupedViewAvailable?: boolean;
  onPreferences?: () => void;
  onAbout?: () => void;
  exportRequest?: number;
  followLive?: boolean;
  onFollowLiveChange?: (enabled: boolean) => void;
  isPlaying?: boolean | null;
  capturePending?: boolean;
  isRecording?: boolean;
  onTogglePlay?: (isPlaying: boolean) => void;
  onClearMessages?: () => void;
  onDeleteSelected?: () => void;
  onExportJSON?: (scope: ExportScope) => void;
  onExportCSV?: (scope: ExportScope) => void;
  exportScopes?: Record<ExportScope, RetainedExportScope>;
  exportPending?: boolean;
  hasSelection?: boolean;
  selectionCount?: number;
  connectedDevices?: number;
  totalDevices?: number;
  messageCount?: number;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  activeEventCount?: number;
  appMode?: AppMode;
  onAppModeChange?: (mode: AppMode) => void;
  onRecordProfile?: () => void;
}

const PauseIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={20}
    height={20}
    viewBox="0 0 16 20"
    className="text-primary"
  >
    <path
      fill="currentColor"
      d="M1.675 19.465h2.75c1.1 0 1.672-.573 1.672-1.682V1.673C6.097.544 5.524.007 4.425 0h-2.75C.575 0 0 .573 0 1.673v16.11c-.006 1.11.567 1.682 1.675 1.682Zm8.87 0h2.74c1.109 0 1.674-.573 1.674-1.682V1.673C14.96.544 14.394 0 13.285 0h-2.74C9.434 0 8.86.573 8.86 1.673v16.11c0 1.11.569 1.682 1.684 1.682Z"
    />
  </svg>
);

const PlayIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={20}
    height={20}
    viewBox="0 0 21 21"
    className="text-base-content/60"
  >
    <path
      fill="currentColor"
      d="M3.951 20.505c.496 0 .929-.186 1.46-.491l13.81-7.99c1.009-.595 1.422-1.041 1.422-1.766 0-.724-.413-1.171-1.422-1.755L5.411.505C4.88.197 4.448.023 3.952.023 3 .023 2.334.745 2.334 1.902v16.715c0 1.156.666 1.887 1.617 1.887Z"
    />
  </svg>
);

const ClearIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={18}
    height={18}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
  </svg>
);

// Grouped view icon (stacked bars representing grouped events)
const GroupedViewIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="3" width="18" height="6" rx="1" />
    <rect x="3" y="11" width="18" height="6" rx="1" />
  </svg>
);

// Flat view icon (list of individual items)
const FlatViewIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <circle cx="4" cy="6" r="1" fill="currentColor" />
    <circle cx="4" cy="12" r="1" fill="currentColor" />
    <circle cx="4" cy="18" r="1" fill="currentColor" />
  </svg>
);


// Monitor mode icon (eye)
const MonitorIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

// Emulate mode icon (sliders)
const EmulateIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="1" y1="14" x2="7" y2="14" />
    <line x1="9" y1="8" x2="15" y2="8" />
    <line x1="17" y1="16" x2="23" y2="16" />
  </svg>
);

// Record icon (filled circle inside outlined ring — distinguishes "record"
// from a generic dot and reads at small sizes)
const RecordIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
  >
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" fill="currentColor" />
  </svg>
);

const Toolbar: React.FunctionComponent<IToolbarProps> = ({
  groupedViewAvailable = true,
  onPreferences, onAbout, exportRequest = 0,
  followLive = true, onFollowLiveChange,
  onTogglePlay,
  isPlaying = null,
  capturePending = false,
  isRecording = false,
  onClearMessages,
  onDeleteSelected,
  onExportJSON,
  onExportCSV,
  exportScopes,
  exportPending = false,
  hasSelection,
  selectionCount,
  connectedDevices = 0,
  totalDevices = 0,
  messageCount = 0,
  viewMode = 'grouped',
  onViewModeChange,
  activeEventCount = 0,
  appMode = 'monitor',
  onAppModeChange,
  onRecordProfile,
}) => {
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const scope = exportScopes?.[exportScope];
  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (exportRequest > 0) setShowExportMenu(true); }, [exportRequest]);
  useEffect(() => {
    if (showExportMenu) exportMenuRef.current?.querySelector('select')?.focus();
  }, [showExportMenu]);
  useEffect(() => { setShowExportMenu(false); }, [appMode]);

  const toggle = useCallback(() => {
    const newState = !isPlaying;
    onTogglePlay?.(newState);
  }, [isPlaying, onTogglePlay]);

  const handleExport = useCallback((format: 'json' | 'csv') => {
    setShowExportMenu(false);
    if (format === 'json') {
      onExportJSON?.(exportScope);
    } else {
      onExportCSV?.(exportScope);
    }
  }, [onExportJSON, onExportCSV, exportScope]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!showExportMenu) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showExportMenu]);

  return (
    <header className="desktop-toolbar shrink-0 px-3 py-2 border-b border-subtle">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center rounded-md border border-subtle bg-base-200" aria-label="Application mode">
          <button className={`toolbar-btn !w-auto px-3 gap-1.5 ${appMode === 'monitor' ? 'toolbar-btn-active' : ''}`} aria-pressed={appMode === 'monitor'} onClick={() => onAppModeChange?.('monitor')} title="Monitor - View incoming MIDI messages"><MonitorIcon /><span>Monitor</span></button>
          <button className={`toolbar-btn !w-auto px-3 gap-1.5 ${appMode === 'emulate' ? 'toolbar-btn-active' : ''}`} aria-pressed={appMode === 'emulate'} onClick={() => onAppModeChange?.('emulate')} title="Emulate - Send MIDI using device profiles"><EmulateIcon /><span>Emulate</span></button>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-xs" onClick={onPreferences}>Preferences</button>
          <details className="relative desktop-overflow">
            <summary className="btn btn-xs" aria-label="More actions">More</summary>
            <div className="absolute right-0 top-full z-50 mt-1 w-56 rounded border border-subtle bg-base-200 shadow-lg p-2 flex flex-col gap-1" onKeyDown={(event) => {
              if (event.key === 'Escape') { const details = event.currentTarget.closest('details')!; details.open = false; details.querySelector('summary')?.focus(); }
            }} onClick={(event) => {
              if ((event.target as Element).closest('button')) { const details = event.currentTarget.closest('details')!; details.open = false; }
            }}>
              {appMode === 'monitor' && <>
                <button className="btn btn-sm justify-start" onClick={onClearMessages} title="Clear all messages"><ClearIcon />Clear history</button>
                {hasSelection && <button className="btn btn-sm justify-start text-error" onClick={onDeleteSelected} title={`Delete ${selectionCount} selected`}><TrashFill className="w-4 h-4" />Delete {selectionCount} selected</button>}
              </>}
              <button className="btn btn-sm justify-start" onClick={onRecordProfile} title="Record a device profile"><RecordIcon />Record Profile</button>
              <button className="btn btn-sm justify-start" onClick={onAbout}>About MIDIScout</button>
              <StatusIndicator connectedCount={connectedDevices} totalCount={totalDevices} />
            </div>
          </details>
        </div>
      </div>
      {appMode === 'emulate' && <span role="status" className="text-xs">{isPlaying === null ? 'Capture unknown' : isPlaying ? 'Capturing' : 'Paused'}</span>}
      {appMode === 'monitor' && <div className="flex items-center gap-2 flex-wrap mt-2">
        <button className={`toolbar-btn ${isPlaying ? 'toolbar-btn-active' : ''}`} onClick={toggle}
          title={isPlaying === null ? 'Loading capture state' : isRecording ? 'Finish or cancel profile recording before pausing capture' : isPlaying ? 'Pause capture' : 'Resume capture'}
          aria-label={isPlaying ? 'Pause capture' : 'Resume capture'} disabled={isPlaying === null || capturePending || isRecording}>
          {isPlaying ? <PauseIcon /> : <PlayIcon />}
        </button>
        <span className="text-xs" role="status">{isPlaying === null ? 'Capture unknown' : isPlaying ? 'Capturing' : 'Paused'}</span>
        <div className="flex rounded border border-subtle">
          <button className={`toolbar-btn ${viewMode === 'grouped' ? 'toolbar-btn-active' : ''}`} disabled={!groupedViewAvailable} aria-pressed={viewMode === 'grouped'} onClick={() => onViewModeChange?.('grouped')} title="Grouped view - Shows related MIDI events together"><GroupedViewIcon /></button>
          <button className={`toolbar-btn ${viewMode === 'flat' ? 'toolbar-btn-active' : ''}`} aria-pressed={viewMode === 'flat'} onClick={() => onViewModeChange?.('flat')} title="Flat view - Shows individual MIDI messages"><FlatViewIcon /></button>
        </div>
        <button className="btn btn-xs" aria-pressed={followLive} onClick={() => onFollowLiveChange?.(!followLive)}>Follow live</button>
        <div className="ml-auto">
        {/* Export dropdown */}
        <div className="relative" ref={exportMenuRef}>
          <button
            ref={exportButtonRef}
            className={`toolbar-btn flex items-center gap-1 ${messageCount === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
            onClick={() => messageCount > 0 && setShowExportMenu(!showExportMenu)}
            title={messageCount === 0 ? 'No messages to export' : 'Export messages'}
            disabled={messageCount === 0 || exportPending || appMode !== 'monitor'}
            aria-expanded={showExportMenu}
          >
            <Export />
            <ChevronDown />
          </button>
          {showExportMenu && (
            <div className="absolute top-full right-0 mt-1 bg-base-200 border border-subtle rounded-md shadow-lg z-50 min-w-[240px]" onKeyDown={(event) => { if (event.key === 'Escape') { setShowExportMenu(false); exportButtonRef.current?.focus(); } }}>
              <label className="block p-3 text-sm">Export scope
                <select aria-label="Export scope" className="select select-sm w-full" value={exportScope} onChange={(event) => setExportScope(event.target.value as ExportScope)}>
                  <option value="all">All retained messages</option>
                  <option value="filtered">Filtered retained messages</option>
                  <option value="selected">Selected retained messages</option>
                </select>
              </label>
              {scope && <div className="px-3 text-sm" role="status">
                {scope.groupCount !== undefined && `${scope.groupCount} group${scope.groupCount === 1 ? '' : 's'} / `}
                {scope.ids.length} retained message{scope.ids.length === 1 ? '' : 's'}
                {scope.incomplete && <p>Incomplete history: only retained group members will be exported.</p>}
              </div>}
              <button
                className="w-full px-3 py-2 text-left text-sm hover:bg-subtle transition-colors"
                disabled={scope?.ids.length === 0 || exportPending}
                onClick={() => handleExport('json')}
              >
                Export as JSON
              </button>
              <button
                className="w-full px-3 py-2 text-left text-sm hover:bg-subtle transition-colors"
                disabled={scope?.ids.length === 0 || exportPending}
                onClick={() => handleExport('csv')}
              >
                Export as CSV
              </button>
            </div>
          )}
        </div>

        </div>
        {viewMode === 'grouped' && activeEventCount > 0 && <span className="text-xs">{activeEventCount} active</span>}
      </div>}
    </header>
  );
};

export default Toolbar;
