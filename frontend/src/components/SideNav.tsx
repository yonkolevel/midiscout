import * as React from 'react';
import SquareFill from './icons/Square';
import CircleFill from './icons/Circle';

type Item = {
  name: string;
  icon?: string;
  id: string;
};

interface SideNavProps {
  items: Item[];
}

const SideNav: React.FunctionComponent<SideNavProps> = ({ items }) => {
  const [selectedDevice, setSelectedDevice] = React.useState<
    string | undefined
  >();

  return (
    <ul className='menu bg-base-300 w-56 p-0 [&_li>*]:rounded-none h-[100%]'>
      {items.map((item) => {
        
        const isSelected = item.id === selectedDevice

        return (
          <li
            key={item.id}
            className={`
          flex

          ${isSelected && 'bg-orange-700'}`}
          >
            <a
              onClick={() => {
                setSelectedDevice(item.id);
              }}
            >
              <CircleFill className={`${isSelected ? 'text-success' : 'text-primary'}`} />
              {item.name}
            </a>
          </li>
        );})}
    </ul>
  );
};

export default SideNav;
