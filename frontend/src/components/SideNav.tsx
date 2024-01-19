import * as React from 'react';

type Item = {
    name: string;
    icon?: string;
    id: string
}

interface SideNavProps {
    items: Item[]
}

const SideNav: React.FunctionComponent<SideNavProps> = ({items}) => {
  return (
    <ul className='menu bg-base-200 w-56 p-0 [&_li>*]:rounded-none h-[100%]'>
      {items.map((item) => (
        <li key={item.id}>
          <svg
            xmlns='http://www.w3.org/2000/svg'
            className='h-5 w-5'
            fill='red'
            viewBox='0 0 24 24'
            stroke='red'
          >
            <path
              stroke-linecap='round'
              stroke-linejoin='round'
              stroke-width='2'
              d='M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6'
            />
          </svg>

          <a>{item.name}</a>
        </li>
      ))}
    </ul>
  );
};

export default SideNav;
