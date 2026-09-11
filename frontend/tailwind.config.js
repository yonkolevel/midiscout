/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['ui-monospace', '"SFMono-Regular"', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        muted: 'rgb(var(--muted) / <alpha-value>)',
        'signal-note': 'rgb(var(--signal-note) / <alpha-value>)',
        'signal-cc': 'rgb(var(--signal-cc) / <alpha-value>)',
        'signal-pitch': 'rgb(var(--signal-pitch) / <alpha-value>)',
        'signal-pressure': 'rgb(var(--signal-pressure) / <alpha-value>)',
        'signal-system': 'rgb(var(--signal-system) / <alpha-value>)',
      },
      spacing: {
        sidebar: '240px',
        'sidebar-collapsed': '48px',
        toolbar: '48px',
        'detail-panel': '280px',
      },
      fontSize: {
        xxs: ['0.75rem', { lineHeight: '1rem' }],
      },
      borderColor: {
        subtle: 'rgb(var(--border-subtle) / <alpha-value>)',
        medium: 'rgb(var(--control-border) / <alpha-value>)',
      },
      backgroundColor: {
        subtle: 'rgb(var(--muted) / 0.08)',
      },
    },
  },
  plugins: [require('daisyui')],
  daisyui: {
    darkTheme: 'scout-dark',
    themes: [
      {
        'scout-light': {
          'color-scheme': 'light',
          neutral: '#24272B', 'neutral-content': '#FAF9F6',
          'base-100': '#FAF9F6', 'base-200': '#F0EFEB', 'base-300': '#E5E4DF', 'base-content': '#24272B',
          primary: '#913009', 'primary-content': '#FFFFFF',
          secondary: '#06528E', 'secondary-content': '#FFFFFF',
          accent: '#88305A', 'accent-content': '#FFFFFF',
          success: '#085839', 'success-content': '#FFFFFF',
          info: '#5F3796', 'info-content': '#FFFFFF',
          warning: '#684800', 'warning-content': '#FFFFFF',
          error: '#9B202C', 'error-content': '#FFFFFF',
          '--muted': '70 74 80',
          '--border-subtle': '214 213 208', '--control-border': '123 127 133',
          '--signal-note': '8 88 57', '--signal-cc': '6 82 142', '--signal-pitch': '95 55 150',
          '--signal-pressure': '136 48 90', '--signal-system': '104 72 0',
        },
        'scout-dark': {
          'color-scheme': 'dark',
          neutral: '#1B1D21', 'neutral-content': '#F1F1ED',
          'base-100': '#1B1D21', 'base-200': '#22252A', 'base-300': '#2B2E34', 'base-content': '#F1F1ED',
          primary: '#FF9F76', 'primary-content': '#311407',
          secondary: '#83C5FF', 'secondary-content': '#10283B',
          accent: '#F5A0CD', 'accent-content': '#341728',
          success: '#6EE7B7', 'success-content': '#092C20',
          info: '#C6AAFF', 'info-content': '#261940',
          warning: '#EDCD7A', 'warning-content': '#302600',
          error: '#FF9DA5', 'error-content': '#3C1218',
          '--muted': '182 186 191',
          '--border-subtle': '63 67 75', '--control-border': '123 129 138',
          '--signal-note': '110 231 183', '--signal-cc': '131 197 255', '--signal-pitch': '198 170 255',
          '--signal-pressure': '245 160 205', '--signal-system': '237 205 122',
        },
      },
    ],
  },
};
