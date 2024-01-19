import React from 'react';

const Container: React.FunctionComponent<{
  children: React.ReactNode;
}> = ({ children }) => {
  return (
    <div className='mx-auto p-[24px]'>
      {children}
    </div>
  );
};

export default Container;
