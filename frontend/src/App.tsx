import { useEffect, useState } from 'react';
import './App.css';
import { GetDevices } from '../wailsjs/go/main/App';
import Container from './components/Container';
import TopNav from './components/TopNav';
import SideNav from './components/SideNav';
import MessagesTable from './components/MessagesTable';
import Toolbar from './components/Toolbar';

type MIDIDevice = {
  Name: string;
  Manufacturer: string;
  DeviceID: string;
};

function App() {
  const [midiDevices, setMIDIDevices] = useState<MIDIDevice[]>([]);
  const [name, setName] = useState('');
  const updateName = (e: any) => setName(e.target.value);
  const updateMIDIDevices = (result: MIDIDevice[]) => setMIDIDevices(result);

  function getDevices() {
    GetDevices().then(updateMIDIDevices);
  }

  useEffect(() => {
    getDevices();
  }, []);


  return (
    <div id='App' className='h-screen overflow-y-hidden'>
      <Toolbar />
      <TopNav />
      <div className='grid grid-cols-4 h-full'>
        <div className='col-span-1'>
          <SideNav
            items={midiDevices.map((d) => ({ id: d.DeviceID, name: d.Name }))}
          />
        </div>
        <div className='col-span-3'>
          <MessagesTable />
        </div>
      </div>
    </div>
  );
}

export default App;
