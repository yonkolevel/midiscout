import { useCallback, useEffect, useState } from 'react';
import './App.css';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';
import {
  EventsEmit,
  EventsOff,
  EventsOn,
  EventsOnMultiple,
  EventsOnce,
} from '../wailsjs/runtime';
import { Filter, MIDIDevice, MIDIMessage } from './types';
import Modal from './components/Modal';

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

  return (
    <div id='App' className='h-screen'>
      <div className='grid grid-cols-4 h-screen gap-10'>
        <div className='col-span-1 bg-base-300 m-w-96'>
          <SideNav
            items={midiDevices.map((d) => ({ id: d.DeviceID, name: d.Name }))}
            onSelectedDeviceChange={(device) => setSelectedDevice(device)}
          />
        </div>
        <div className='col-span-3 h-screen'>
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
          <MessagesTable
            messages={midiMessages}
            selectedDevice={selectedDevice}
            filter={filter}
          />
        </div>
      </div>
      <Modal />
    </div>
  );
}

export default App;
