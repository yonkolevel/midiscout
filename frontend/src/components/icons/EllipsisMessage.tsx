import * as React from 'react';

interface Props extends React.HtmlHTMLAttributes<SVGElement> {}

const EllipsisMessage: React.FunctionComponent<Props> = ({
  className,
  ...props
}) => (
  <svg
    xmlns='http://www.w3.org/2000/svg'
    width={18.495}
    height={16.677}
    className={className || 'text-white'}
    {...props}
  >
    <path
      fill='currentColor'
      fillOpacity={0.85}
      d='M18.089 7.276c0 4.179-3.993 7.268-9.635 7.272-.087 0-.18-.006-.28-.012a.667.667 0 0 0-.391.14c-1.406 1-3.696 2-4.646 2-.625 0-.824-.492-.48-.927.307-.399 1.07-1.25 1.527-2.004.073-.136.032-.254-.109-.332C1.512 12.032 0 9.787 0 7.276 0 3.248 4.02 0 9.045 0c5.023 0 9.044 3.248 9.044 7.276Zm-6.453.059c0 .678.549 1.225 1.225 1.225.664 0 1.224-.547 1.224-1.225a1.224 1.224 0 0 0-2.45 0Zm-3.816 0a1.224 1.224 0 1 0 2.449 0c0-.677-.547-1.224-1.224-1.224-.678 0-1.225.547-1.225 1.224Zm-3.81 0c0 .678.554 1.225 1.225 1.225.67 0 1.218-.547 1.218-1.225 0-.677-.554-1.224-1.218-1.224-.671 0-1.225.547-1.225 1.224Z'
    />
  </svg>
);

export default EllipsisMessage;
