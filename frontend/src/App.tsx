import { useCallback, useEffect, useState, useMemo } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';
import { EventsEmit, EventsOff, EventsOn } from '../wailsjs/runtime';
import { Filter, MIDIDevice, MIDIMessage, MessageType } from './types';
import FeedbackModal from './components/FeedbackModal';
import MessageDetailModal from './components/MessageDetailModal';
import posthog from 'posthog-js';
import { useSelection } from './hooks/useSelection';

function App() {
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [midiMessages, setMidiMessages] = useState<MIDIMessage[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>();
  const [filter, setFilter] = useState<Filter>();
  const [listenToMidiMessages, setListenToMidiMessages] = useState(true);
  const [detailMessage, setDetailMessage] = useState<MIDIMessage | null>(null);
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

  useEffect(() => {
    EventsOn('connected_devices', updateMIDIDevices);

    EventsOn('midi_message', updateMessage);

    return () => {
      EventsOff('connected_devices');
      EventsOff('midi_message');
    };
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

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'a') {
        e.preventDefault();
        selection.selectAll(visibleMessages);
      }
      if (e.key === 'Escape') {
        selection.clearSelection();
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
    <div id='App' className='h-screen'>
      <div className='grid grid-cols-4 h-screen'>
        <div className='col-span-1 bg-base-300 m-w-96 p-2 border-r border-slate-800	'>
          <SideNav
            items={midiDevices.map((d) => ({ id: d.DeviceID, name: d.Name }))}
            onSelectedDeviceChange={(device) => setSelectedDevice(device)}
          />
        </div>
        <div className='col-span-3 h-screen flex flex-col justify-between'>
          <div>
            <Toolbar
              onTogglePlay={(value: boolean) => {
                const event = value == false ? 'stop_listen' : 'start_listen';
                EventsEmit(event);
              }}
              onClearMessages={() => {
                EventsEmit('clear_messages');
                setMidiMessages([]);
                selection.clearSelection();
              }}
              onDeleteSelected={handleDeleteSelected}
              hasSelection={selection.hasSelection}
              selectionCount={selection.selectedIds.length}
            />
            <FiltersBar
              onFilterChange={(f) => {
                setFilter(f);
              }}
            />
            <div className='flex-grow'>
              <MessagesTable
                messages={midiMessages}
                selectedDevice={selectedDevice}
                filter={filter}
                selectedIds={selection.selectedIds}
                onToggleSelection={selection.toggleSelection}
                onRowDoubleClick={setDetailMessage}
              />
            </div>
          </div>
          <div className='px-4 py-2 bg-base-300 justify-self-end	'>
            <div className='text-xs'>{midiMessages.length} Received</div>
          </div>
        </div>
      </div>
      <FeedbackModal />
      <MessageDetailModal
        message={detailMessage}
        onClose={() => setDetailMessage(null)}
      />
    </div>
  );
}

export default App;
