/** @type {import('tailwindcss').Config} */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Open Sans', 'sans-serif'],
      },
      colors: {
        green: '#00FF9E',
        orange: '#FF5C24',
        pink: '#FF245B',
        black: '#1A1C20',
        blue: '#2496FF',
        purple: '#8557FF',
      },
    },
  },
  plugins: [require('daisyui')],
  daisyui: {
    themes: [
      {
        scout: {
          neutral: '#1A1C20',
          'base-100': '#1A1C20',
          primary: '#FF5C24',
          accent: '#FF245B',
          success: '#00FF9E',
          error: '#FF5E57',
        },
      },
      'light',
    ],
  },
};
