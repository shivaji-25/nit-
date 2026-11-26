/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#1F5C3A',
          dark: '#164229',
          light: '#E9F2EC',
        },
        accent: {
          DEFAULT: '#E8A317',
          dark: '#C4860E',
          light: '#FEF6E4',
        },
        canvas: '#F7F7F5',
        ink: '#1A1A1A',
        muted: '#6B7280',
        status: {
          ok: '#16A34A',
          warn: '#D97706',
          flag: '#DC2626',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        card: '12px',
        input: '8px',
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(16, 24, 40, 0.06), 0 1px 2px -1px rgba(16, 24, 40, 0.04)',
      },
    },
  },
  plugins: [],
};
