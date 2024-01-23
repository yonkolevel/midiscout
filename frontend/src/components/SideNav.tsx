import * as React from 'react';
import SquareFill from './icons/Square';
import CircleFill from './icons/Circle';
import EllipsisMessage from './icons/EllipsisMessage';
import PianoKeys from './icons/PianoKeys';

type Item = {
  name: string;
  icon?: string;
  id: string;
};

interface SideNavProps {
  items: Item[];
  onSelectedDeviceChange?: (device: string) => void;
}

const SideNav: React.FunctionComponent<SideNavProps> = ({ items, onSelectedDeviceChange }) => {
  const [selectedDevice, setSelectedDevice] = React.useState<
    string | undefined
  >();

  return (
    <div className='flex flex-col justify-between h-screen'>
      <ul className='menu h-screen bg-base-300 w-56 p-4 [&_li>*]:rounded-none'>
        {items.map((item) => {
          const isSelected = item.id === selectedDevice;

          return (
            <li
              key={item.id}
              className={`
          flex

          ${isSelected && 'bg-orange-700'}`}
            >
              <a
                onClick={() => {
                  if (selectedDevice === item.id) {
                    setSelectedDevice(undefined);
                    if (onSelectedDeviceChange) {
                      onSelectedDeviceChange('');
                    }
                    return;
                  }

                  setSelectedDevice(item.id);
                  if (onSelectedDeviceChange) {
                    onSelectedDeviceChange(item.id);
                  }
                }}
                className='text-xs'
              >
                <PianoKeys
                  className={`${isSelected ? 'text-success' : 'text-primary'}`}
                />
                {item.name}
              </a>
            </li>
          );
        })}
      </ul>
      <div className='p-4'>
        <button
          className='btn btn-ghost text-xs'
          // @ts-ignore
          onClick={() => document.getElementById('my_modal_5').showModal()}
        >
          <EllipsisMessage />
          Share your feedback
        </button>
      </div>
    </div>
  );
};

export default SideNav;
