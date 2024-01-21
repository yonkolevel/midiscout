import * as React from 'react';
import { MIDIMessage } from '../types';
import ChevronDown from './icons/ChevronDown';
import Container from './Container';

interface IMessagesTableProps {
  messages: MIDIMessage[];
}

interface IFiltersProps {}

const Filters: React.FunctionComponent<IFiltersProps> = (props) => {
  return (
    <div className='flex flex-row justify-even w-full'>
      <div className='dropdown dropdown-bottom'>
        <div tabIndex={0} role='button' className='btn m-1'>
          Note
          <ChevronDown />
        </div>
        <ul
          tabIndex={0}
          className='dropdown-content z-[1] menu p-2 shadow bg-base-300 rounded-box w-52'
        >
          <li>
            <a>Note</a>
          </li>
          <li>
            <a>Type</a>
          </li>
        </ul>
      </div>

      <div className='dropdown dropdown-bottom'>
        <div tabIndex={0} role='button' className='btn m-1'>
          Contains
          <ChevronDown />
        </div>
        <ul
          tabIndex={0}
          className='dropdown-content z-[1] menu p-2 shadow bg-base-300 rounded-box w-52'
        >
          <li>
            <a>Contains</a>
          </li>
          <li>
            <a>Not contains</a>
          </li>
        </ul>
      </div>
    </div>
  );
};

const MessagesTable: React.FunctionComponent<IMessagesTableProps> = ({
  messages: tableData,
}) => {
  return (
    <Container>
      <div className='relative w-full'>
        <div className='z-10 bg-base-100'>
          <Filters />
          <div className='divider before:bg-orange-700 after:bg-orange-700'></div>
        </div>
        <div className='pr-4 flex-none overflow-hidden lg:overflow-auto max-h-96'>
          <table className='table table-zebra px-8'>
            <thead >
              <tr>
                <th scope='col' className='py-3 px-6'>
                  ID
                </th>
                <th scope='col' className='py-3 px-6'>
                  Type
                </th>
                <th scope='col' className='py-3 px-6'>
                  Channel
                </th>
                <th scope='col' className='py-3 px-6'>
                  Data
                </th>
              </tr>
            </thead>
            <tbody>
              {tableData.map((row) => (
                <tr
                  key={row.ID}
                  //   className='bg-white border-b dark:bg-gray-800 dark:border-gray-700'
                >
                  <td className='py-4 px-6'>{row.ID}</td>
                  <td className='py-4 px-6'>{row.Type}</td>
                  <td className='py-4 px-6'>{row.Channel}</td>
                  <td className='py-4 px-6'>{row.Note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Container>
  );
};

export default MessagesTable;
