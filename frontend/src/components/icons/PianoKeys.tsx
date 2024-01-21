import * as React from 'react';

interface Props extends React.HtmlHTMLAttributes<SVGElement> {}


const PianoKeys: React.FunctionComponent<Props> = ({className, ...props}) => {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      width={18.91}
      height={14.585}
      className={className || 'text-white'}
      {...props}
    >
      <path
        fill='#fff'
        fillOpacity={0.85}
        d='M6.181 1.097H3.635v6.631c0 .56.354.774.722.774h1.109c.368 0 .715-.215.715-.774Zm4.342 0H7.98v6.631c0 .56.368.774.714.774h1.117c.368 0 .712-.215.712-.774Zm4.345 0h-2.546v6.631c0 .56.348.774.716.774h1.115c.368 0 .715-.215.715-.774ZM4.536 7.148v6.404h.75V7.148Zm4.344 0v6.404h.75V7.148Zm4.343 0v6.404h.75V7.148Zm-10.66 7.437H15.94c1.692 0 2.562-.863 2.562-2.53V2.54c0-1.668-.87-2.537-2.562-2.537H2.563C.877.003 0 .872 0 2.54v9.515c0 1.667.877 2.53 2.563 2.53Zm.089-1.53c-.727 0-1.121-.376-1.121-1.136V2.675c0-.76.394-1.14 1.12-1.14h13.2c.72 0 1.122.38 1.122 1.14v9.245c0 .76-.401 1.136-1.121 1.136Z'
      />
    </svg>
  );
};

export default PianoKeys;
