import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';
import DetailPanel from './components/DetailPanel';
import { EventsEmit, EventsOff, EventsOn } from '../wailsjs/runtime';
import { ExportMessagesJSON, ExportMessagesCSV } from '../wailsjs/go/main/App';
import { Filter, MIDIDevice, MIDIMessage } from './types';
import FeedbackModal from './components/FeedbackModal';
import posthog from 'posthog-js';
import { useSelection } from './hooks/useSelection';
import { useLocalStorage } from './hooks/useLocalStorage';

function App() {
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [midiMessages, setMidiMessages] = useState<MIDIMessage[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>();
  const [filter, setFilter] = useState<Filter>();
  const [detailMessage, setDetailMessage] = useState<MIDIMessage | null>(null);
  const [detailPanelHeight, setDetailPanelHeight] = useLocalStorage('midiscout-detail-height', 280);
  const [favorites, setFavorites] = useLocalStorage<string[]>('midiscout-favorites', []);
  const [sidebarCollapsed, setSidebarCollapsed] = useLocalStorage('midiscout-sidebar-collapsed', false);
  const selection = useSelection();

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

  const updateMIDIDevices = useCallback((devices: MIDIDevice[]) => {
    const midiDevices = Object.keys(devices).map<MIDIDevice>((name) => ({
      Name: name,
      Manufacturer: 'Unknown',
      DeviceID: name,
    }));

    posthog.capture('connected_devices', { devices: midiDevices });
    posthog.setPersonProperties({ devices: midiDevices });

    setMIDIDevices(midiDevices);
  }, []);

  const updateMessage = useCallback((message: MIDIMessage) => {
    setMidiMessages((messages) => [...messages, message]);
  }, []);

  const eventsRegistered = useRef(false);

  useEffect(() => {
    // Only register once to avoid missing events during React Strict Mode remount
    if (eventsRegistered.current) return;
    eventsRegistered.current = true;

    EventsOn('connected_devices', updateMIDIDevices);
    EventsOn('midi_message', updateMessage);
  }, [updateMIDIDevices, updateMessage]);

  useEffect(() => {
    posthog.init(import.meta.env.VITE_POSTHOG_API_KEY, {
      api_host: 'https://us.posthog.com',
    });

    posthog.capture('homepage_viewed');
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (selection.selectedIds.length === 0) return;

    EventsEmit('delete_messages', selection.selectedIds);
    setMidiMessages((messages) =>
      messages.filter((m) => !selection.selectedIds.includes(m.ID))
    );
    selection.clearSelection();
  }, [selection]);

  const handleToggleFavorite = useCallback((deviceId: string) => {
    setFavorites((prev) =>
      prev.includes(deviceId)
        ? prev.filter((id) => id !== deviceId)
        : [...prev, deviceId]
    );
  }, [setFavorites]);

  const handleRowDoubleClick = useCallback((message: MIDIMessage) => {
    setDetailMessage(message);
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
      if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
        e.preventDefault();
        selection.selectAll(visibleMessages);
      }
      if (e.key === 'Escape') {
        selection.clearSelection();
        setDetailMessage(null);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selection.hasSelection) {
        e.preventDefault();
        handleDeleteSelected();
      }
      if (e.key === 'Enter' && selection.hasSelection) {
        e.preventDefault();
        const firstSelectedId = selection.selectedIds[0];
        const message = midiMessages.find((m) => m.ID === firstSelectedId);
        if (message) {
          setDetailMessage(message);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visibleMessages, selection, handleDeleteSelected, midiMessages]);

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
          />
        </aside>

        {/* Main Content */}
        <main className="flex flex-col h-screen overflow-hidden">
          <Toolbar
            onTogglePlay={(isPlaying: boolean) => {
              const event = isPlaying ? 'start_listen' : 'stop_listen';
              EventsEmit(event);
            }}
            onClearMessages={() => {
              EventsEmit('clear_messages');
              setMidiMessages([]);
              selection.clearSelection();
              setDetailMessage(null);
            }}
            onDeleteSelected={handleDeleteSelected}
            onExportJSON={handleExportJSON}
            onExportCSV={handleExportCSV}
            hasSelection={selection.hasSelection}
            selectionCount={selection.selectedIds.length}
            connectedDevices={midiDevices.length}
            totalDevices={midiDevices.length}
            messageCount={midiMessages.length}
          />

          <FiltersBar onFilterChange={setFilter} />

          <MessagesTable
            messages={midiMessages}
            selectedDevice={selectedDevice}
            filter={filter}
            selectedIds={selection.selectedIds}
            onToggleSelection={selection.toggleSelection}
            onRowDoubleClick={handleRowDoubleClick}
          />

          {/* Detail Panel */}
          {detailMessage && (
            <DetailPanel
              message={detailMessage}
              height={detailPanelHeight}
              onHeightChange={setDetailPanelHeight}
              onClose={() => setDetailMessage(null)}
            />
          )}

          {/* Footer */}
          <div className="px-4 py-2 border-t border-subtle bg-base-200 flex-shrink-0">
            <div className="text-xs text-base-content/60">
              {midiMessages.length} messages received
            </div>
          </div>
        </main>
      </div>

      <FeedbackModal />
    </div>
  );
}

export default App;
