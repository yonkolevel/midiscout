import * as React from 'react';

interface ITopNavProps {}

const TopNav: React.FunctionComponent<ITopNavProps> = (props) => {
  return (
    <div className='flex justify-between items-center p-4'>
      <button className='btn btn-active btn-sm'>All</button>
      <button className='btn btn-ghost btn-sm'>Note On</button>
      <button className='btn btn-ghost btn-sm'>Note Off</button>
      <button className='btn btn-ghost btn-sm'>Control Change</button>
      <button className='btn btn-ghost btn-sm'>Program Change</button>
      <button className='btn btn-ghost btn-sm'>Pitch Bend</button>
      <button className='btn btn-ghost btn-sm'>Aftertouch</button>
      <button className='btn btn-ghost btn-sm'>Poly Aftertouch</button>
      <button className='btn btn-ghost btn-sm'>Sysex</button>
    </div>
  );
};

export default TopNav;
