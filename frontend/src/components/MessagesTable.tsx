import * as React from 'react';

interface IMessagesTableProps {}

const MessagesTable: React.FunctionComponent<IMessagesTableProps> = (props) => {
     const tableData = [
       { id: 1, type: 'Type 1', channel: 'Channel A', data: 'Data 1' },
       { id: 2, type: 'Type 2', channel: 'Channel B', data: 'Data 2' },
       // Add more data as needed
     ];

  return (
    <div className='overflow-x-auto relative'>
      <table className='table table-zebra'>
        <thead>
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
              key={row.id}
            //   className='bg-white border-b dark:bg-gray-800 dark:border-gray-700'
            >
              <td className='py-4 px-6'>{row.id}</td>
              <td className='py-4 px-6'>{row.type}</td>
              <td className='py-4 px-6'>{row.channel}</td>
              <td className='py-4 px-6'>{row.data}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  
};

export default MessagesTable;
