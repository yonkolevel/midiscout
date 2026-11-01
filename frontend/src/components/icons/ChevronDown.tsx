import * as React from 'react';

interface IChevronDownProps {}

const ChevronDown: React.FunctionComponent<IChevronDownProps> = (props) => {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      width={14.244}
      height={8.557}
      {...props}
    >
      <path
        fill='currentColor'
        fillOpacity={0.85}
        d='M6.923 8.557a.953.953 0 0 0 .703-.311l5.949-6.094a.864.864 0 0 0 .263-.63.899.899 0 0 0-.903-.913c-.247 0-.477.1-.654.274L6.541 6.77h.763L1.558.883A.918.918 0 0 0 .902.609.898.898 0 0 0 0 1.522c0 .246.094.457.262.636l5.95 6.088c.211.21.44.31.71.31Z'
      />
    </svg>
  );
};

export default ChevronDown;
