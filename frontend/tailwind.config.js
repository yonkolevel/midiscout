/** @type {import('tailwindcss').Config} */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      sans: ['ui-sans-serif', 'system-ui'],
      serif: ['ui-serif', 'system-ui'],
      mono: ['ui-monospace', 'SFMono-Regular'],
    },
  },
  plugins: [require('daisyui')],
  daisyui: {
    themes: ['forest'],
  },
};
