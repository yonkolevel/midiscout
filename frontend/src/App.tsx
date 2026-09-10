import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import Toolbar from './components/Toolbar';
import ConfirmCaptureDialog from './components/ConfirmCaptureDialog';
import DetailPanel from './components/DetailPanel';
import { EventsDisplay } from './components/events';
import { EventsEmit, EventsOn } from '../wailsjs/runtime';
import {
  ExportMessagesJSON,
  ExportMessagesCSV,
  EnableVirtualDestination,
  DisableVirtualDestination,
  IsVirtualDestinationEnabled,
  EnableVirtualOutput,
  DisableVirtualOutput,
  IsVirtualOutputEnabled,
  SendNoteOn,
  SendNoteOff,
  GetOutputPorts,
  GetDevices,
  GetRecordingSources,
  SpyOnOutput,
  UnspyOutput,
  GetSpyingOutputs,
} from '../wailsjs/go/main/App';
import { eventFilterFor } from './utils/eventFilter';
import { Filter, MIDIDevice, MIDIMessage } from './types';
import { ViewMode, GroupedEvent } from './types/events';
import { AppMode } from './types/profiles';
import FeedbackModal from './components/FeedbackModal';
import EmulationView from './components/emulation/EmulationView';
import RecordProfileModal from './components/emulation/RecordProfileModal';
import posthog from 'posthog-js';
import { blocksStreamKeyboard } from './utils/keyboardScope';
import { useSelection } from './hooks/useSelection';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useGroupedEvents } from './hooks/useGroupedEvents';
import { useProfiles } from './hooks/useProfiles';

function App() {
  const topologyReady = useRef(false);
  const hydrateTopologyWhenReady = useRef<() => void>(() => {});
  const [topologyStatus, setTopologyStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [midiMessages, setMidiMessages] = useState<MIDIMessage[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>();
  const [filter, setFilter] = useState<Filter>('all');
  const [inspected, setInspected] = useState<{ kind: 'message'; id: number } | { kind: 'event'; id: string } | null>(null);
  const [detailPanelHeight, setDetailPanelHeight] = useLocalStorage('midiscout-detail-height', 280);
  const [favorites, setFavorites] = useLocalStorage<string[]>('midiscout-favorites', []);
  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage('midiscout-sidebar-collapsed', false);
  const [viewMode, setViewMode] = useLocalStorage<ViewMode>('midiscout-view-mode', 'grouped');
  const activeViewMode = eventFilterFor(filter) === null ? 'flat' : viewMode;
  const handleFilterChange = (next: Filter) => {
    setFilter(next);
    if (eventFilterFor(next) === null) setViewMode('flat');
  };
  const [appMode, setAppMode] = useLocalStorage<AppMode>('midiscout-app-mode', 'monitor');
  const selection = useSelection();
  const groupedEvents = useGroupedEvents();
  const detailMessage = inspected?.kind === 'message' ? midiMessages.find((message) => message.ID === inspected.id) : undefined;
  const detailEvent = inspected?.kind === 'event' ? groupedEvents.events.find((event) => event.id === inspected.id) : undefined;
  const retainedEventIds = useMemo(() => groupedEvents.events.map((event) => event.id), [groupedEvents.events]);
  const eventSelection = useSelection<string>(retainedEventIds);
  const profilesHook = useProfiles();
  const [captureConfirmation, setCaptureConfirmation] = useState<{ kind: 'delete'; ids: number[] } | { kind: 'clear' } | null>(null);
  const [showRecordModal, setShowRecordModal] = useState(false);

  const [recordingSources, setRecordingSources] = useState<string[]>([]);
  const [recordingSourcesLoading, setRecordingSourcesLoading] = useState(false);
  const [recordingSourcesError, setRecordingSourcesError] = useState('');
  const [recordingSourcesRetry, setRecordingSourcesRetry] = useState(0);

  // Virtual destination, virtual output, and output spy state
  const [isVirtualEnabled, setIsVirtualEnabled] = useState(false);
  const [isVirtualOutputEnabled, setIsVirtualOutputEnabled] = useState(false);
  const [outputPorts, setOutputPorts] = useState<string[]>([]);
  const [spyingOutputs, setSpyingOutputs] = useState<string[]>([]);

  useEffect(() => {
    if (!showRecordModal) return;
    let active = true;
    setRecordingSourcesLoading(true);
    setRecordingSourcesError('');
    GetRecordingSources().then((sources) => {
      if (active) setRecordingSources(sources);
    }).catch((error) => {
      if (active) setRecordingSourcesError(`Failed to load recording inputs: ${String(error)}`);
    }).finally(() => { if (active) setRecordingSourcesLoading(false); });
    return () => { active = false; };
  }, [showRecordModal, midiDevices, isVirtualEnabled, spyingOutputs, recordingSourcesRetry, profilesHook.captureState?.available]);

  const visibleMessages = useMemo(() => {
    let filtered = midiMessages;
    if (selectedDevice) {
      filtered = filtered.filter((m) => m.DeviceID === selectedDevice);
    }
    if (filter && filter !== 'all') {
      filtered = filtered.filter((m) => m.Type === filter);
    }
    return filtered;
  }, [midiMessages, selectedDevice, filter]);

  const updateMIDIDevices = useCallback((names: string[]) => {
    const midiDevices = names.map<MIDIDevice>((name) => ({
      Name: name,
      Manufacturer: 'Unknown',
      DeviceID: name,
    }));

    posthog.capture('connected_devices', { devices: midiDevices });
    posthog.setPersonProperties({ devices: midiDevices });

    setMIDIDevices(midiDevices);
    setTopologyStatus('ready');
  }, []);

  const updateMessage = useCallback((message: MIDIMessage) => {
    setMidiMessages((messages) => [...messages, message]);
  }, []);

  const removeMessageSelection = selection.removeIds;

  // Handle trimmed messages from backend (when max limit is reached)
  const handleMessagesTrimmed = useCallback((trimmedIds: number[]) => {
    if (!trimmedIds || trimmedIds.length === 0) return;
    const idSet = new Set(trimmedIds);
    setMidiMessages((messages) => messages.filter((m) => !idSet.has(m.ID)));
    // Also clear selection for trimmed messages
    removeMessageSelection(trimmedIds);
  }, [removeMessageSelection]);

  useEffect(() => {
    let active = true;
    let receivedLiveTopology = false;
    const cancel = [
      EventsOn('connected_devices', (devices: Record<string, boolean>) => {
        receivedLiveTopology = true;
        updateMIDIDevices(Object.keys(devices));
      }),
      EventsOn('midi_message', updateMessage),
      EventsOn('midi_messages_trimmed', handleMessagesTrimmed),
    ];
    // Retry only an early empty snapshot at readiness. A nonempty snapshot or
    // any live topology remains authoritative; no duplicate stream subscriptions.
    let earlyEmpty = false;
    const hydrate = (ready: boolean) => {
      GetDevices().then((devices) => {
        if (active && !receivedLiveTopology) {
          updateMIDIDevices((devices ?? []).map((device) => device.Name));
          earlyEmpty = !ready && (devices ?? []).length === 0;
          if (earlyEmpty && topologyReady.current) refreshEarlySnapshot();
        }
      }).catch((error) => {
        if (active && !receivedLiveTopology) {
          setTopologyStatus('error');
          console.error('Failed to load connected devices:', error);
        }
      });
    };
    const refreshEarlySnapshot = () => {
      if (!active || receivedLiveTopology || !earlyEmpty) return;
      earlyEmpty = false;
      hydrate(true);
    };
    hydrateTopologyWhenReady.current = refreshEarlySnapshot;
    hydrate(topologyReady.current);
    return () => {
      active = false;
      if (hydrateTopologyWhenReady.current === refreshEarlySnapshot) hydrateTopologyWhenReady.current = () => {};
      cancel.forEach((unsubscribe) => unsubscribe());
    };
  }, [updateMIDIDevices, updateMessage, handleMessagesTrimmed]);

  useEffect(() => {
    topologyReady.current = profilesHook.captureState?.available ?? false;
    if (topologyReady.current) hydrateTopologyWhenReady.current();
  }, [profilesHook.captureState?.available]);

  useEffect(() => {
    posthog.init(import.meta.env.VITE_POSTHOG_API_KEY, {
      api_host: 'https://us.posthog.com',
    });

    posthog.capture('homepage_viewed');
  }, []);

  // Hydrate routing after initialization; live acknowledgements supersede snapshots.
  useEffect(() => {
    let active = true;
    let liveVirtual = false;
    let liveOutput = false;
    let liveSpies = false;
    const loadSourcesState = async () => {
      try {
        const virtualEnabled = await IsVirtualDestinationEnabled();
        if (active && !liveVirtual) setIsVirtualEnabled(virtualEnabled);

        const virtualOutputEnabled = await IsVirtualOutputEnabled();
        if (active && !liveOutput) setIsVirtualOutputEnabled(virtualOutputEnabled);

        const ports = await GetOutputPorts();
        if (active) setOutputPorts(ports || []);

        const spying = await GetSpyingOutputs();
        if (active && !liveSpies) setSpyingOutputs(spying || []);
      } catch (error) {
        console.error('Failed to load sources state:', error);
      }
    };

    if (profilesHook.captureState?.available) loadSourcesState();

    // Listen for backend events
    const cancelVirtual = EventsOn('virtual_enabled', (enabled: boolean) => {
      liveVirtual = true;
      setIsVirtualEnabled(enabled);
    });
    const cancelOutput = EventsOn('virtual_output_enabled', (enabled: boolean) => {
      liveOutput = true;
      setIsVirtualOutputEnabled(enabled);
    });
    const cancelSpyStarted = EventsOn('spy_started', (outputName: string) => {
      liveSpies = true;
      setSpyingOutputs((prev) => [...prev, outputName]);
    });
    const cancelSpyStopped = EventsOn('spy_stopped', (outputName: string) => {
      liveSpies = true;
      setSpyingOutputs((prev) => prev.filter((n) => n !== outputName));
    });

    return () => {
      active = false;
      cancelVirtual();
      cancelOutput();
      cancelSpyStarted();
      cancelSpyStopped();
    };
  }, [profilesHook.captureState?.available]);

  // Refresh output ports when devices change
  useEffect(() => {
    if (!profilesHook.captureState?.available) return;
    let active = true;
    const refreshOutputPorts = async () => {
      try {
        const ports = await GetOutputPorts();
        if (active) setOutputPorts(ports || []);
      } catch (error) {
        console.error('Failed to refresh output ports:', error);
      }
    };
    refreshOutputPorts();
    return () => { active = false; };
  }, [midiDevices, profilesHook.captureState?.available]);

  const handleToggleVirtual = useCallback(async (enabled: boolean) => {
    try {
      if (enabled) {
        await EnableVirtualDestination();
      } else {
        await DisableVirtualDestination();
      }
      setIsVirtualEnabled(enabled);
    } catch (error) {
      console.error('Failed to toggle virtual destination:', error);
    }
  }, []);

  const handleToggleVirtualOutput = useCallback(async (enabled: boolean) => {
    try {
      if (enabled) {
        await EnableVirtualOutput();
      } else {
        await DisableVirtualOutput();
      }
      setIsVirtualOutputEnabled(enabled);
    } catch (error) {
      console.error('Failed to toggle virtual output:', error);
    }
  }, []);

  const handleSendTestNote = useCallback(async () => {
    try {
      await SendNoteOn(1, 60, 100);
      setTimeout(async () => {
        try {
          await SendNoteOff(1, 60);
        } catch (error) {
          console.error('Failed to send NoteOff:', error);
        }
      }, 300);
    } catch (error) {
      console.error('Failed to send test note:', error);
    }
  }, []);

  const handleToggleSpyOutput = useCallback(async (outputName: string, enabled: boolean) => {
    try {
      if (enabled) {
        await SpyOnOutput(outputName);
      } else {
        await UnspyOutput(outputName);
      }
    } catch (error) {
      console.error('Failed to toggle spy output:', error);
    }
  }, []);

  const activeSelectedIds = useMemo(() => {
    if (appMode !== 'monitor' || activeViewMode !== 'flat') return [];
    const visibleIds = new Set(visibleMessages.map((message) => message.ID));
    return selection.selectedIds.filter((id) => visibleIds.has(id));
  }, [appMode, activeViewMode, visibleMessages, selection.selectedIds]);

  const handleDeleteSelected = useCallback(() => {
    if (activeSelectedIds.length === 0 || captureConfirmation) return;
    setCaptureConfirmation({ kind: 'delete', ids: activeSelectedIds });
  }, [activeSelectedIds, captureConfirmation]);

  const confirmedIds = useMemo(() => {
    if (captureConfirmation?.kind !== 'delete') return [];
    const retained = new Set(midiMessages.map((message) => message.ID));
    return captureConfirmation.ids.filter((id) => retained.has(id));
  }, [captureConfirmation, midiMessages]);

  const confirmCaptureMutation = () => {
    if (appMode !== 'monitor') return;
    if (captureConfirmation?.kind === 'delete' && activeViewMode === 'flat' && confirmedIds.length) {
      EventsEmit('delete_messages', confirmedIds);
      const removed = new Set(confirmedIds);
      setMidiMessages((messages) => messages.filter((message) => !removed.has(message.ID)));
      selection.removeIds(confirmedIds);
    } else if (captureConfirmation?.kind === 'clear') {
      EventsEmit('clear_messages');
      setMidiMessages([]);
      groupedEvents.clearEvents();
      selection.clearSelection();
      eventSelection.clearSelection();
    }
    setCaptureConfirmation(null);
  };

  const handleToggleFavorite = useCallback((deviceId: string) => {
    setFavorites((prev) =>
      prev.includes(deviceId)
        ? prev.filter((id) => id !== deviceId)
        : [...prev, deviceId]
    );
  }, [setFavorites]);

  const handleRowDoubleClick = useCallback((message: MIDIMessage) => {
    setInspected({ kind: 'message', id: message.ID });
  }, []);

  const handleEventDoubleClick = useCallback((event: GroupedEvent) => {
    setInspected({ kind: 'event', id: event.id });
  }, []);

  const handleExportJSON = useCallback(async () => {
    try {
      const filepath = await ExportMessagesJSON();
      if (filepath) {
        posthog.capture('export_json', { messageCount: midiMessages.length });
      }
    } catch (error) {
      console.error('Export failed:', error);
    }
  }, [midiMessages.length]);

  const handleExportCSV = useCallback(async () => {
    try {
      const filepath = await ExportMessagesCSV();
      if (filepath) {
        posthog.capture('export_csv', { messageCount: midiMessages.length });
      }
    } catch (error) {
      console.error('Export failed:', error);
    }
  }, [midiMessages.length]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (appMode !== 'monitor' || blocksStreamKeyboard(e)) return;
      if (activeViewMode === 'flat' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selection.selectAll(visibleMessages);
      }
      if (e.key === 'Escape') {
        if (activeViewMode === 'flat') selection.clearSelection();
        else eventSelection.clearSelection();
        setInspected(null);
      }
      if (activeViewMode === 'flat' && (e.key === 'Delete' || e.key === 'Backspace') && activeSelectedIds.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleMessages, selection, eventSelection, handleDeleteSelected, activeSelectedIds.length, activeViewMode, appMode]);

  return (
    <div id="App" className="h-screen bg-base-100">
      <div className="grid grid-cols-[auto_1fr] h-screen">
        {/* Sidebar */}
        <aside className={`transition-all duration-200 ${sidebarCollapsed ? 'w-12' : 'w-60'}`}>
          <SideNav
            devices={midiDevices.map((d) => ({
              id: d.DeviceID,
              name: d.Name,
              isConnected: true,
            }))}
            favorites={favorites}
            selectedDevice={selectedDevice}
            isCollapsed={sidebarCollapsed}
            onSelectedDeviceChange={setSelectedDevice}
            onToggleFavorite={handleToggleFavorite}
            onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
            isVirtualEnabled={isVirtualEnabled}
            onToggleVirtual={handleToggleVirtual}
            isVirtualOutputEnabled={isVirtualOutputEnabled}
            onToggleVirtualOutput={handleToggleVirtualOutput}
            onSendTestNote={handleSendTestNote}
            outputPorts={outputPorts}
            spyingOutputs={spyingOutputs}
            onToggleSpyOutput={handleToggleSpyOutput}
            appMode={appMode}
            profiles={profilesHook.profiles}
            selectedProfileId={profilesHook.selectedProfileId}
            onSelectProfile={profilesHook.setSelectedProfileId}
            onDeleteProfile={profilesHook.deleteProfile}
            onRecordProfile={() => setShowRecordModal(true)}
          />
        </aside>

        {/* Main Content */}
        <main tabIndex={-1} className="flex flex-col h-screen overflow-hidden">
          {profilesHook.captureError && <div role="alert" className="text-error text-sm px-4 py-2">
            {profilesHook.captureError}
            <button className="btn btn-xs ml-2" onClick={profilesHook.retryCapture} disabled={profilesHook.capturePending}>Retry capture state</button>
          </div>}
          <Toolbar
            isPlaying={profilesHook.captureState?.available ? profilesHook.captureState.capturing : null}
            capturePending={profilesHook.capturePending}
            isRecording={profilesHook.isRecording}
            onTogglePlay={profilesHook.setCapturing}
            onClearMessages={() => {
              if (appMode === 'monitor') setCaptureConfirmation({ kind: 'clear' });
            }}
            onDeleteSelected={handleDeleteSelected}
            onExportJSON={handleExportJSON}
            onExportCSV={handleExportCSV}
            hasSelection={activeSelectedIds.length > 0}
            selectionCount={activeSelectedIds.length}
            connectedDevices={midiDevices.length}
            totalDevices={midiDevices.length}
            messageCount={midiMessages.length}
            viewMode={activeViewMode}
            onViewModeChange={(next) => setViewMode(eventFilterFor(filter) === null ? 'flat' : next)}
            activeEventCount={groupedEvents.activeCount}
            appMode={appMode}
            onAppModeChange={setAppMode}
            onRecordProfile={() => setShowRecordModal(true)}
          />

          {appMode === 'monitor' ? (
            <>
              <FiltersBar filter={filter} onFilterChange={handleFilterChange} />

              <EventsDisplay
                viewMode={activeViewMode}
                emptyCaptureMessage={!profilesHook.captureState
                  ? 'Loading capture state.'
                  : !profilesHook.captureState.available
                  ? 'Capture unavailable. Check capture status above.'
                  : !profilesHook.captureState.capturing
                  ? 'Capture is paused. Resume capture to receive MIDI.'
                  : midiDevices.length === 0 && !isVirtualEnabled && spyingOutputs.length === 0
                  ? topologyStatus === 'loading'
                    ? 'Loading input devices.'
                    : topologyStatus === 'error'
                    ? 'Input discovery unavailable. Waiting for a device update or Virtual Input.'
                    : 'No input devices connected. Connect a MIDI input or enable Virtual Input.'
                  : 'Waiting for MIDI input.'}
                groupedEvents={groupedEvents.events}
                selectedEventIds={eventSelection.selectedIds}
                onEventSelectionChange={eventSelection.setSelectedIds}
                onEventDoubleClick={handleEventDoubleClick}
                messages={midiMessages}
                selectedDevice={selectedDevice}
                filter={filter}
                selectedMessageIds={selection.selectedIds}
                onMessageSelectionChange={selection.setSelectedIds}
                onMessageDoubleClick={handleRowDoubleClick}
              />

              {inspected && (
                <DetailPanel
                  key={`${inspected.kind}:${inspected.id}`}
                  message={detailMessage}
                  event={detailEvent}
                  unavailable={!detailMessage && !detailEvent}
                  height={detailPanelHeight}
                  onHeightChange={setDetailPanelHeight}
                  onClose={() => setInspected(null)}
                />
              )}

              {/* Footer */}
              <div className="px-4 py-2 border-t border-subtle bg-base-200 flex-shrink-0">
                <div className="text-xs text-base-content/60">
                  {midiMessages.length} messages received
                </div>
              </div>
            </>
          ) : (
            <EmulationView
              profile={profilesHook.selectedProfile}
              isVirtualOutputEnabled={isVirtualOutputEnabled}
            />
          )}
        </main>
      </div>

      <FeedbackModal />

      {captureConfirmation && (
        <ConfirmCaptureDialog
          title={captureConfirmation.kind === 'delete' ? 'Delete selected messages?' : 'Clear capture history?'}
          description={captureConfirmation.kind === 'delete'
            ? `${confirmedIds.length} selected retained message${confirmedIds.length === 1 ? '' : 's'} in Monitor / Messages will be deleted. This cannot be undone.`
            : `All capture history: ${midiMessages.length} retained message${midiMessages.length === 1 ? '' : 's'} and ${groupedEvents.events.length} groups across all devices and filters. Includes messages arriving before confirmation. Saved profiles are not affected. This cannot be undone.`}
          confirmLabel={captureConfirmation.kind === 'delete' ? 'Delete messages' : 'Clear capture history'}
          disabled={captureConfirmation.kind === 'delete' && confirmedIds.length === 0}
          onConfirm={confirmCaptureMutation}
          onCancel={() => setCaptureConfirmation(null)}
        />
      )}

      {showRecordModal && (
        <RecordProfileModal
          devices={recordingSources.map((id) => ({ id, name: id, isConnected: true }))}
          sourcesLoading={recordingSourcesLoading}
          sourcesError={recordingSourcesError}
          onRetrySources={() => setRecordingSourcesRetry((retry) => retry + 1)}
          isCapturing={profilesHook.captureState?.available ? profilesHook.captureState.capturing : null}
          recordingError={profilesHook.captureState?.recordingError}
          recordingSession={profilesHook.captureState?.recordingSession}
          recordingDeviceId={profilesHook.captureState?.recordingDeviceId}
          isRecording={profilesHook.isRecording}
          recordingControls={profilesHook.recordingControls}
          onStartRecording={profilesHook.startRecording}
          onStopRecording={profilesHook.stopRecording}
          onSaveProfile={profilesHook.saveProfile}
          onClose={() => setShowRecordModal(false)}
        />
      )}
    </div>
  );
}

export default App;
