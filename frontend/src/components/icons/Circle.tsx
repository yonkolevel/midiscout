import * as React from 'react';

interface Props extends React.HtmlHTMLAttributes<SVGElement> {}

const CircleFill: React.FunctionComponent<Props> = ({
  className,
  ...props
}) => {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      width={16.548}
      height={16.145}
      className={className || 'text-white'}
      {...props}
    >
      <path
        fill='currentColor'
        fillOpacity={0.85}
        d='M8.07 16.14c4.421 0 8.071-3.655 8.071-8.07 0-4.421-3.656-8.07-8.077-8.07C3.65 0 0 3.649 0 8.07c0 4.415 3.657 8.07 8.07 8.07Z'
      />
    </svg>
  );
};

export default CircleFill;
