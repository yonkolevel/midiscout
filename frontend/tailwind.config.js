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
      spacing: {
        sidebar: '240px',
        'sidebar-collapsed': '48px',
        toolbar: '48px',
        'detail-panel': '280px',
      },
      fontSize: {
        xxs: ['0.625rem', { lineHeight: '0.875rem' }],
      },
      borderColor: {
        subtle: 'rgba(255, 255, 255, 0.08)',
        medium: 'rgba(255, 255, 255, 0.12)',
      },
      backgroundColor: {
        subtle: 'rgba(255, 255, 255, 0.04)',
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
          'base-200': '#1E2025',
          'base-300': '#252830',
          'base-content': '#E5E7EB',
          primary: '#FF5C24',
          'primary-content': '#FFFFFF',
          secondary: '#2496FF',
          'secondary-content': '#FFFFFF',
          accent: '#FF245B',
          'accent-content': '#FFFFFF',
          success: '#00FF9E',
          'success-content': '#000000',
          info: '#8557FF',
          'info-content': '#FFFFFF',
          warning: '#FFD33F',
          'warning-content': '#000000',
          error: '#FF5E57',
          'error-content': '#FFFFFF',
        },
      },
    ],
  },
};
