import { useEffect, useState } from 'react';
import logo from './assets/images/logo-universal.png';
import './App.css';
import { GetDevices } from '../wailsjs/go/main/App';
import Container from './components/Container';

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

  console.log(midiDevices);
  return (
    <div id='App'>
      <Container>
        {midiDevices.map((device, index) => (
          <h1 className='text-3xl font-bold underline'>{device.Name}</h1>
        ))}

        <button className='btn btn-primary w-64 rounded-full'>Button</button>
      </Container>
    </div>
  );
}

export default App;
