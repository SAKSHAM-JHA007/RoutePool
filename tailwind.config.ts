import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'accent-amber': '#F59E0B',
        'on-accent-amber': '#0F1E36',
        success: '#006A61',
        'on-success': '#FFFFFF',
        'success-container': '#CCFBF1',
        'on-success-container': '#003732',
        warning: '#B45309',
        'on-warning': '#FFFFFF',
        'warning-container': '#FEF3C7',
        'on-warning-container': '#451A03',
        primary: '#0D1117',
        'on-primary': '#FFFFFF',
        'primary-container': '#161B22',
        'on-primary-container': '#D1D9E6',
        secondary: '#00B386',
        'on-secondary': '#FFFFFF',
        'secondary-container': '#D1FAE5',
        'on-secondary-container': '#064E3B',
        error: '#BA1A1A',
        'on-error': '#FFFFFF',
        'error-container': '#FEE2E2',
        'on-error-container': '#7F1D1D',
        background: '#F5F7FB',
        surface: '#F5F7FB',
        'surface-card': '#FFFFFF',
        'surface-low': '#F1F5F9',
        'surface-container': '#E2E8F0',
        'on-surface': '#0F172A',
        'on-surface-variant': '#475569',
        outline: '#64748B',
        'outline-variant': '#E2E8F0',
      },
      fontFamily: {
        sans: [
          'var(--font-sans)',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          'var(--font-sans)',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
