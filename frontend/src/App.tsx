import { useCallback, useEffect, useState } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';
import { EventsEmit, EventsOff, EventsOn } from '../wailsjs/runtime';
import { Filter, MIDIDevice, MIDIMessage, MessageType } from './types';
import FeedbackModal from './components/FeedbackModal';
import posthog from 'posthog-js';

function App() {
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [midiMessages, setMidiMessages] = useState<MIDIMessage[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>();
  const [filter, setFilter] = useState<Filter>();
  const [listenToMidiMessages, setListenToMidiMessages] = useState(true);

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
              }}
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
              />
            </div>
          </div>
          <div className='px-4 py-2 bg-base-300 justify-self-end	'>
            <div className='text-xs'>{midiMessages.length} Received</div>
          </div>
        </div>
      </div>
      <FeedbackModal />
    </div>
  );
}

export default App;
