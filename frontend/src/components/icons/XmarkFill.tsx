import * as React from 'react';

interface Props extends React.HtmlHTMLAttributes<SVGElement> {}


const XmarkFill: React.FunctionComponent<Props> = ({
  className,
  ...props
}) => (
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
      d='M16.141 8.07c0 4.415-3.65 8.07-8.071 8.07C3.657 16.14 0 12.485 0 8.07 0 3.649 3.65 0 8.064 0c4.42 0 8.077 3.649 8.077 8.07Zm-6.01-3.075L8.07 7.04 6.024 5a.712.712 0 0 0-.519-.208.717.717 0 0 0-.73.732c0 .193.074.373.215.514l2.038 2.039-2.038 2.046a.701.701 0 0 0-.215.513c0 .412.32.74.73.74.211 0 .395-.071.54-.216L8.07 9.124l2.035 2.037a.713.713 0 0 0 .532.216.735.735 0 0 0 .744-.74.687.687 0 0 0-.222-.519l-2.036-2.04 2.042-2.046a.694.694 0 0 0 .222-.52.726.726 0 0 0-.737-.732.689.689 0 0 0-.518.215Z'
    />
  </svg>
);
export default XmarkFill;
