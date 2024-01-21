import { useEffect, useState } from 'react';
import './App.css';
import Container from './components/Container';
import FiltersBar from './components/FiltersBar';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';
import { EventsOn } from '../wailsjs/runtime';
import { MIDIDevice, MIDIMessage } from './types';
import Modal from './components/Modal';




function App() {
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [midiMessages, setMidiMessages] = useState<MIDIMessage[]>([]);

  const updateMIDIDevices = (result: MIDIDevice[]) => setMIDIDevices(result);

  useEffect(() => {
    const cancelConnectedDevices = EventsOn(
      'connected_devices',
      (devices: any) => {
        const midiDevices = Object.keys(devices).map<MIDIDevice>(
          (name, index) => ({
            Name: name,
            Manufacturer: 'Unknown',
            DeviceID: name,
          })
        );

        updateMIDIDevices(midiDevices);
      }
    );

    const cancelMidiMessages = EventsOn(
      'midi_message',
      (message: MIDIMessage) => {
        console.log(message)
        setMidiMessages((messages) => [...messages, message]);
      }
    );

    return () => {
      cancelConnectedDevices();
      cancelMidiMessages();
    };
  }, []);

  return (
    <div id='App' className='h-screen'>
      <div className='grid grid-cols-4 h-screen gap-10'>
        <div className='col-span-1 bg-base-300'>
          <SideNav
            items={midiDevices.map((d) => ({ id: d.DeviceID, name: d.Name }))}
          />
        </div>
        <div className='col-span-3 h-screen'>
          <Toolbar />
          <FiltersBar />
          <MessagesTable messages={midiMessages} />
        </div>
      </div>
      <Modal />
    </div>
  );
}

export default App;
