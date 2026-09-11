import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import Toolbar from './components/Toolbar';
import DesktopCommands, { DesktopActions } from './components/DesktopCommands';
import NoteReleaseStatus from './components/NoteReleaseStatus';
import { useNoteReleases } from './hooks/useNoteReleases';
import WorkspaceDialog from './components/WorkspaceDialog';
import ConfirmCaptureDialog from './components/ConfirmCaptureDialog';
import DetailPanel from './components/DetailPanel';
import { EventsDisplay } from './components/events';
import { EventsEmit, EventsOn } from '../wailsjs/runtime';
import {
  ExportMessagesScoped,
  EnableVirtualDestination,
  DisableVirtualDestination,
  IsVirtualDestinationEnabled,
  EnableVirtualOutput,
  DisableVirtualOutput,
  IsVirtualOutputEnabled,
  BeginHeldNote,
  GetMIDIOutputRoute,
  ReadOutputPorts,
  GetDevices,
  GetRecordingSources,
  SpyOnOutput,
  UnspyOutput,
  GetSpyingOutputs,
} from '../wailsjs/go/main/App';
import { ExportScope, RetainedExportScope, retainedGroupScope } from './utils/exportScope';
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
import { useAppearance } from './hooks/useAppearance';
import { useGroupedEvents } from './hooks/useGroupedEvents';
import { useProfiles } from './hooks/useProfiles';

function App() {
  const appearance = useAppearance();
  const { releases, releaseNote } = useNoteReleases();
  const [workspacePage, setWorkspacePage] = useState<'preferences' | 'about' | null>(null);
  const [exportRequest, setExportRequest] = useState(0);
  const topologyReady = useRef(false);
  const hydrateTopologyWhenReady = useRef<() => void>(() => {});
  const topologyRevision = useRef(0);
  const retryTopology = useRef<() => void>(() => {});
  const [topologyError, setTopologyError] = useState('');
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
  const [followLive, setFollowLive] = useState(true);
  const selection = useSelection();
  const groupedEvents = useGroupedEvents();
  const detailMessage = inspected?.kind === 'message' ? midiMessages.find((message) => message.ID === inspected.id) : undefined;
  const detailEvent = inspected?.kind === 'event' ? groupedEvents.events.find((event) => event.id === inspected.id) : undefined;
  const retainedEventIds = useMemo(() => groupedEvents.events.map((event) => event.id), [groupedEvents.events]);
  const eventSelection = useSelection<string>(retainedEventIds);
  const profilesHook = useProfiles();
  const [captureConfirmation, setCaptureConfirmation] = useState<{ kind: 'delete'; ids: number[] } | { kind: 'clear' } | null>(null);
  const [profileDeletion, setProfileDeletion] = useState<{ id: string; name: string } | null>(null);
  const [profileDeletePending, setProfileDeletePending] = useState(false);
  const [profileDeleteError, setProfileDeleteError] = useState('');
  const confirmProfileDeletion = async () => {
    if (!profileDeletion || profileDeletePending || appMode !== 'emulate') return;
    setProfileDeletePending(true);
    setProfileDeleteError('');
    try { await profilesHook.deleteProfile(profileDeletion.id); setProfileDeletion(null); }
    catch (error) { setProfileDeleteError(`Failed to delete saved profile: ${String(error)}`); }
    finally { setProfileDeletePending(false); }
  };
  const [showRecordModal, setShowRecordModal] = useState(false);

  const [recordingSources, setRecordingSources] = useState<string[]>([]);
  const [recordingSourcesLoading, setRecordingSourcesLoading] = useState(false);
  const [recordingSourcesError, setRecordingSourcesError] = useState('');
  const [recordingSourcesRetry, setRecordingSourcesRetry] = useState(0);

  // Virtual destination, virtual output, and output spy state
  const [isVirtualEnabled, setIsVirtualEnabled] = useState(false);
  const [isVirtualOutputEnabled, setIsVirtualOutputEnabled] = useState(false);
  const [outputRoute, setOutputRoute] = useState('');
  const outputRouteRevision = useRef(0);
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
    setTopologyError('');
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
        ++topologyRevision.current;
        updateMIDIDevices(Object.keys(devices));
      }),
      EventsOn('midi_message', updateMessage),
      EventsOn('midi_messages_trimmed', handleMessagesTrimmed),
    ];
    // Retry only an early empty snapshot at readiness. A nonempty snapshot or
    // any live topology remains authoritative; no duplicate stream subscriptions.
    let earlyEmpty = false;
    const hydrate = (ready: boolean) => {
      const revision = ++topologyRevision.current;
      setTopologyStatus('loading');
      setTopologyError('');
      GetDevices().then((devices) => {
        if (active && !receivedLiveTopology && revision === topologyRevision.current) {
          updateMIDIDevices((devices ?? []).map((device) => device.Name));
          earlyEmpty = !ready && (devices ?? []).length === 0;
          if (earlyEmpty && topologyReady.current) refreshEarlySnapshot();
        }
      }).catch((error) => {
        if (active && !receivedLiveTopology && revision === topologyRevision.current) {
          setTopologyStatus('error');
          setTopologyError(`Failed to load input devices: ${String(error)}`);
        }
      });
    };
    const refreshEarlySnapshot = () => {
      if (!active || receivedLiveTopology || !earlyEmpty) return;
      earlyEmpty = false;
      hydrate(true);
    };
    retryTopology.current = () => { receivedLiveTopology = false; hydrate(topologyReady.current); };
    hydrateTopologyWhenReady.current = refreshEarlySnapshot;
    hydrate(topologyReady.current);
    return () => {
      active = false;
      ++topologyRevision.current;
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

  const [routingStatus, setRoutingStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [routingError, setRoutingError] = useState('');
  const [routingActionError, setRoutingActionError] = useState('');
  const [routingOperation, setRoutingOperation] = useState('');
  const [routingPending, setRoutingPending] = useState(false);
  const [routingRetry, setRoutingRetry] = useState<{ label: string; run: () => Promise<boolean> } | null>(null);
  const routingInFlight = useRef(false);
  const routingRevision = useRef(0);
  const spyAcknowledgements = useRef(new Map<string, number>());
  const routingAcknowledgements = useRef({ virtual: 0, output: 0, spies: 0 });
  const refreshRouting = useCallback(async () => {
    const revision = ++routingRevision.current;
    const routeRevision = ++outputRouteRevision.current;
    const before = { ...routingAcknowledgements.current };
    setRoutingStatus('loading');
    setRoutingError('');
    try {
      const [virtual, output, ports, spies, route] = await Promise.all([
        IsVirtualDestinationEnabled(), IsVirtualOutputEnabled(), ReadOutputPorts(), GetSpyingOutputs(),
        GetMIDIOutputRoute().then((route) => ({ ok: true as const, route }), (error) => ({ ok: false as const, error })),
      ]);
      if (revision !== routingRevision.current) return;
      if (before.virtual === routingAcknowledgements.current.virtual) setIsVirtualEnabled(virtual);
      if (before.output === routingAcknowledgements.current.output) {
        setIsVirtualOutputEnabled(output);
        if (routeRevision === outputRouteRevision.current) {
          if (!route.ok) throw route.error;
          setOutputRoute(output ? route.route : '');
        }
      }
      if (before.spies === routingAcknowledgements.current.spies) setSpyingOutputs(spies || []);
      setOutputPorts(ports || []);
      setRoutingStatus('ready');
    } catch (error) {
      if (revision !== routingRevision.current) return;
      setRoutingStatus('error');
      setRoutingError(`Failed to read MIDI routing: ${String(error)}. Previously loaded destinations may be stale.`);
    }
  }, []);

  useEffect(() => {
    if (profilesHook.captureState?.available) void refreshRouting();
    return () => { ++routingRevision.current; };
  }, [profilesHook.captureState?.available, midiDevices, refreshRouting]);

  useEffect(() => {
    const cancel = [
      EventsOn('virtual_enabled', (enabled: boolean) => {
        routingAcknowledgements.current.virtual++; setIsVirtualEnabled(enabled);
      }),
      EventsOn('virtual_output_enabled', (enabled: boolean) => {
        routingAcknowledgements.current.output++; setIsVirtualOutputEnabled(enabled);
        const revision = ++outputRouteRevision.current;
        setOutputRoute('');
        if (enabled) GetMIDIOutputRoute().then((route) => {
          if (revision === outputRouteRevision.current) setOutputRoute(route);
        }).catch((error) => {
          if (revision !== outputRouteRevision.current) return;
          setRoutingStatus('error'); setRoutingError(`Failed to read MIDI output identity: ${String(error)}`);
        });
      }),
      EventsOn('spy_started', (name: string) => {
        spyAcknowledgements.current.set(name, (spyAcknowledgements.current.get(name) ?? 0) + 1);
        routingAcknowledgements.current.spies++;
        setSpyingOutputs((previous) => previous.includes(name) ? previous : [...previous, name]);
      }),
      EventsOn('spy_stopped', (name: string) => {
        spyAcknowledgements.current.set(name, (spyAcknowledgements.current.get(name) ?? 0) + 1);
        routingAcknowledgements.current.spies++;
        setSpyingOutputs((previous) => previous.filter((port) => port !== name));
      }),
    ];
    return () => { ++outputRouteRevision.current; ++routingAcknowledgements.current.output; cancel.forEach((unsubscribe) => unsubscribe()); };
  }, []);

  const runRoutingAction = async (label: string, run: () => Promise<boolean>) => {
    if (routingInFlight.current) return;
    routingInFlight.current = true;
    setRoutingPending(true);
    setRoutingActionError('');
    setRoutingRetry(null);
    setRoutingOperation(`Updating ${label}…`);
    try {
      const applied = await run();
      setRoutingOperation(applied ? `Updated ${label}` : `Request completed; showing latest acknowledged state for ${label}`);
    }
    catch (error) {
      setRoutingOperation('');
      setRoutingActionError(`Failed to update ${label}: ${String(error)}`);
      setRoutingRetry({ label, run });
    } finally { routingInFlight.current = false; setRoutingPending(false); }
  };

  const handleToggleVirtual = (enabled: boolean) => runRoutingAction('virtual destination', async () => {
    const acknowledgement = ++routingAcknowledgements.current.virtual;
    if (enabled) await EnableVirtualDestination(); else await DisableVirtualDestination();
    if (acknowledgement !== routingAcknowledgements.current.virtual) return false;
    routingAcknowledgements.current.virtual++;
    setIsVirtualEnabled(enabled);
    return true;
  });
  const handleToggleVirtualOutput = (enabled: boolean) => runRoutingAction('virtual output', async () => {
    const acknowledgement = ++routingAcknowledgements.current.output;
    const revision = ++outputRouteRevision.current;
    const current = () => acknowledgement === routingAcknowledgements.current.output && revision === outputRouteRevision.current;
    try {
      if (enabled) await EnableVirtualOutput(); else await DisableVirtualOutput();
      if (!current()) return false;
      setIsVirtualOutputEnabled(enabled);
      const route = enabled ? await GetMIDIOutputRoute() : '';
      if (!current()) return false;
      routingAcknowledgements.current.output++;
      setOutputRoute(route);
      return true;
    } catch (error) {
      if (!current()) return false;
      throw error;
    }
  });

  const testNoteReleases = useRef(new Set<() => void>());
  useEffect(() => () => { testNoteReleases.current.forEach((release) => release()); }, []);
  const handleSendTestNote = useCallback(() => {
    const sent = BeginHeldNote(outputRoute, 1, 60, 100);
    let released = false;
    let timer: ReturnType<typeof setTimeout>;
    const release = () => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      testNoteReleases.current.delete(release);
      void sent.then((token) => releaseNote(token, 1, 60), () => {});
    };
    testNoteReleases.current.add(release);
    void sent.then(() => { if (!released) timer = setTimeout(release, 300); }, (error) => {
      release(); setRoutingActionError(`Failed to send test note: ${String(error)}`);
    });
  }, [outputRoute, releaseNote]);

  const handleToggleSpyOutput = (outputName: string, enabled: boolean) => runRoutingAction(`spy: ${outputName}`, async () => {
    const acknowledgement = spyAcknowledgements.current.get(outputName) ?? 0;
    routingAcknowledgements.current.spies++;
    if (enabled) await SpyOnOutput(outputName); else await UnspyOutput(outputName);
    if (acknowledgement !== (spyAcknowledgements.current.get(outputName) ?? 0)) return false;
    routingAcknowledgements.current.spies++;
    setSpyingOutputs((previous) => enabled ? previous.includes(outputName) ? previous : [...previous, outputName] : previous.filter((port) => port !== outputName));
    return true;
  });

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
    setFollowLive(false);
    setInspected({ kind: 'message', id: message.ID });
  }, []);

  const handleEventDoubleClick = useCallback((event: GroupedEvent) => {
    setFollowLive(false);
    setInspected({ kind: 'event', id: event.id });
  }, []);

  const exportScopes = useMemo<Record<ExportScope, RetainedExportScope>>(() => {
    const ids = midiMessages.map((message) => message.ID);
    if (activeViewMode === 'flat') return {
      all: { ids }, filtered: { ids: visibleMessages.map((message) => message.ID) }, selected: { ids: activeSelectedIds },
    };
    const retained = new Set(ids);
    const eventFilter = eventFilterFor(filter);
    const visible = groupedEvents.events.filter((event) => (!selectedDevice || event.deviceId === selectedDevice) &&
      (eventFilter === 'all' || event.eventType === eventFilter));
    const selected = new Set(eventSelection.selectedIds);
    return { all: { ids }, filtered: retainedGroupScope(visible, retained),
      selected: retainedGroupScope(visible.filter((event) => selected.has(event.id)), retained) };
  }, [midiMessages, activeViewMode, visibleMessages, activeSelectedIds, filter, selectedDevice, groupedEvents.events, eventSelection.selectedIds]);
  const [exportPending, setExportPending] = useState(false);
  const exportInFlight = useRef(false);
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportRetry, setExportRetry] = useState<{ format: 'json' | 'csv'; ids: number[] } | null>(null);
  const exportSnapshot = async (format: 'json' | 'csv', ids: number[]) => {
    if (exportInFlight.current) return;
    exportInFlight.current = true;
    setExportPending(true);
    setExportError('');
    setExportRetry(null);
    setExportStatus(`Exporting ${ids.length} retained message${ids.length === 1 ? '' : 's'}…`);
    try {
      const path = await ExportMessagesScoped(format, ids);
      setExportStatus(path ? `Exported ${ids.length} messages to ${path}` : 'Export cancelled');
    } catch (error) {
      const message = String(error);
      setExportStatus('');
      setExportError(`Export failed: ${message}`);
      if (!message.includes('export scope changed:')) setExportRetry({ format, ids });
    } finally { exportInFlight.current = false; setExportPending(false); }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (appMode !== 'monitor' || blocksStreamKeyboard(e)) return;
      if (activeViewMode === 'flat' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setFollowLive(false);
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

  const desktopActions: DesktopActions = {
    preferences: () => setWorkspacePage('preferences'),
    about: () => setWorkspacePage('about'),
    ...(appMode === 'monitor' ? {
      capture: profilesHook.captureState?.available && !profilesHook.capturePending && !profilesHook.isRecording
        ? () => { void profilesHook.setCapturing(!profilesHook.captureState!.capturing); } : undefined,
      events: eventFilterFor(filter) !== null ? () => setViewMode('grouped') : undefined,
      messages: () => setViewMode('flat'),
      follow: () => setFollowLive((follow) => !follow),
      export: midiMessages.length > 0 && !exportPending ? () => setExportRequest((request) => request + 1) : undefined,
    } : {}),
  };

  return (
    <div id="App" className="h-screen bg-base-100">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] h-screen">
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
            routingDisabled={!profilesHook.captureState?.available || routingPending || routingStatus === 'loading'}
            outputPorts={outputPorts}
            spyingOutputs={spyingOutputs}
            onToggleSpyOutput={handleToggleSpyOutput}
            appMode={appMode}
            profiles={profilesHook.profiles}
            selectedProfileId={profilesHook.selectedProfileId}
            onSelectProfile={profilesHook.setSelectedProfileId}
            profileLibraryReady={profilesHook.libraryStatus === 'ready'}
            profileLibraryWarnings={profilesHook.libraryWarnings.length > 0}
            onDeleteProfile={(id) => {
              const profile = profilesHook.profiles.find((profile) => profile.id === id);
              if (appMode === 'emulate' && profile) { setProfileDeleteError(''); setProfileDeletion({ id, name: profile.name }); }
            }}
            onRecordProfile={() => setShowRecordModal(true)}
          />
        </aside>

        {/* Main Content */}
        <main tabIndex={-1} className="flex flex-col min-w-0 h-screen overflow-hidden">
          <div role="region" aria-label="Workspace status" tabIndex={0} className="workspace-status shrink-0 overflow-y-auto break-words">
          {exportStatus && <div role="status" className="px-4 py-2 text-sm">{exportStatus}</div>}
          {exportError && <div role="alert" className="px-4 py-2 text-sm text-error">{exportError}
            {exportRetry && <button className="btn btn-xs ml-2" onClick={() => exportSnapshot(exportRetry.format, exportRetry.ids)}>Retry export</button>}
          </div>}


          <NoteReleaseStatus releases={releases} releaseNote={releaseNote} />
          {profilesHook.captureError && <div role="alert" className="text-error text-sm px-4 py-2">
            {profilesHook.captureError}
            <button className="btn btn-xs ml-2" onClick={profilesHook.retryCapture} disabled={profilesHook.capturePending}>Retry capture state</button>
          </div>}
          {profilesHook.libraryStatus === 'loading' && <p role="status" className="px-4 py-2 text-sm">Loading profile library…</p>}
          {profilesHook.profileOperation && <p role="status" className="px-4 text-sm">{profilesHook.profileOperation}</p>}
          {profilesHook.libraryError && <div role="alert" className="px-4 py-2 text-sm text-error">{profilesHook.libraryError}
            <button className="btn btn-xs ml-2" onClick={() => profilesHook.loadProfiles()}>Retry profile library</button>
          </div>}
          {profilesHook.libraryWarnings.length > 0 && !profilesHook.libraryError && <div role="alert" className="px-4 py-2 text-sm">
            Profile library incomplete: {profilesHook.profiles.length} usable profiles; {profilesHook.libraryWarnings.length} unreadable files.
            <ul>{profilesHook.libraryWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            <button className="btn btn-xs" disabled={profilesHook.libraryStatus === 'loading'} onClick={() => profilesHook.loadProfiles()}>Retry profile library</button>
          </div>}
          <div role="status" className="px-4 text-sm">
            {!profilesHook.captureState?.available ? 'MIDI routing unavailable' : routingStatus === 'loading' ? 'Loading MIDI routing…' : routingStatus === 'ready' && outputPorts.length === 0 ? 'No output destinations available' : ''}
            {routingOperation && <p>{routingOperation}</p>}
          </div>
          {routingError && <div role="alert" className="px-4 py-2 text-sm text-error">{routingError}
            <button className="btn btn-xs ml-2" disabled={routingPending || !profilesHook.captureState?.available} onClick={refreshRouting}>Retry MIDI routing</button>
          </div>}
          {routingActionError && <div role="alert" className="px-4 py-2 text-sm text-error">{routingActionError}
            {routingRetry && <button className="btn btn-xs ml-2" disabled={routingPending || !profilesHook.captureState?.available} onClick={() => runRoutingAction(routingRetry.label, routingRetry.run)}>Retry routing action</button>}
          </div>}
          {topologyError && <div role="alert" className="px-4 py-2 text-sm text-error">{topologyError}
            <button className="btn btn-xs ml-2" onClick={() => retryTopology.current()}>Retry input devices</button>
          </div>}
          </div>
          <Toolbar
            onPreferences={desktopActions.preferences}
            onAbout={desktopActions.about}
            exportRequest={exportRequest}
            followLive={followLive}
            onFollowLiveChange={desktopActions.follow}
            isPlaying={profilesHook.captureState?.available ? profilesHook.captureState.capturing : null}
            capturePending={profilesHook.capturePending}
            isRecording={profilesHook.isRecording}
            onTogglePlay={desktopActions.capture}
            onClearMessages={() => {
              if (appMode === 'monitor') setCaptureConfirmation({ kind: 'clear' });
            }}
            onDeleteSelected={handleDeleteSelected}
            onExportJSON={(scope) => exportSnapshot('json', [...exportScopes[scope].ids])}
            onExportCSV={(scope) => exportSnapshot('csv', [...exportScopes[scope].ids])}
            exportScopes={exportScopes}
            exportPending={exportPending}
            hasSelection={activeSelectedIds.length > 0}
            selectionCount={activeSelectedIds.length}
            connectedDevices={midiDevices.length}
            totalDevices={midiDevices.length}
            messageCount={midiMessages.length}
            viewMode={activeViewMode}
            onViewModeChange={(next) => desktopActions[next === 'grouped' ? 'events' : 'messages']?.()}
            groupedViewAvailable={!!desktopActions.events}
            activeEventCount={groupedEvents.activeCount}
            appMode={appMode}
            onAppModeChange={setAppMode}
            onRecordProfile={() => setShowRecordModal(true)}
          />

          {appMode === 'monitor' ? (
            <>
              <FiltersBar filter={filter} onFilterChange={handleFilterChange} />

              <div className="stream-workspace flex flex-col flex-1 min-h-0 overflow-hidden">
              <EventsDisplay
                followLive={followLive}
                onFollowLiveChange={setFollowLive}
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
                onEventSelectionChange={(ids) => { setFollowLive(false); eventSelection.setSelectedIds(ids); }}
                onEventDoubleClick={handleEventDoubleClick}
                messages={midiMessages}
                selectedDevice={selectedDevice}
                filter={filter}
                selectedMessageIds={selection.selectedIds}
                onMessageSelectionChange={(ids) => { setFollowLive(false); selection.setSelectedIds(ids); }}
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

              </div>

              {/* Footer */}
              <div className="px-4 py-2 border-t border-subtle bg-base-200 flex-shrink-0">
                <div className="text-xs text-muted">
                  {midiMessages.length} messages received
                </div>
              </div>
            </>
          ) : (
            <EmulationView
              onEnableOutput={() => handleToggleVirtualOutput(true)}
              outputPending={!profilesHook.captureState?.available || routingPending || routingStatus === 'loading'}
              releaseNote={releaseNote}
              outputRoute={outputRoute}
              profile={profilesHook.selectedProfile}
              isVirtualOutputEnabled={isVirtualOutputEnabled}
            />
          )}
        </main>
      </div>

      <DesktopCommands actions={desktopActions} />
      <FeedbackModal />
      {workspacePage && <WorkspaceDialog page={workspacePage} {...appearance} sidebarCollapsed={sidebarCollapsed} onSidebarCollapsedChange={setSidebarCollapsed} onClose={() => setWorkspacePage(null)} />}

      {profileDeletion && <ConfirmCaptureDialog
        title="Delete saved profile?"
        description={`One saved profile: “${profileDeletion.name}” will be deleted. Capture history is not affected. This cannot be undone.`}
        confirmLabel="Delete saved profile" pending={profileDeletePending} error={profileDeleteError}
        onConfirm={confirmProfileDeletion} onCancel={() => setProfileDeletion(null)}
      />}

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
