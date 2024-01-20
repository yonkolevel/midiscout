import * as React from 'react';

interface SquareFillProps extends React.HtmlHTMLAttributes<SVGElement> {}

const SquareFill: React.FunctionComponent<SquareFillProps> = ({
  className,
  ...props
}) => {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      width={14.989}
      height={14.598}
      className={className || 'text-white'}
      {...props}
    >
      <path
        fill='currentColor'
        fillOpacity={0.85}
        d='M2.563 14.598h9.457c1.692 0 2.563-.87 2.563-2.537V2.553c0-1.669-.87-2.537-2.563-2.537H2.563C.877.016 0 .878 0 2.553v9.508c0 1.673.877 2.537 2.563 2.537Z'
      />
    </svg>
  );
};

export default SquareFill;
