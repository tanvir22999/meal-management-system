/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'] },
      colors: {
        // Primary: Emerald Green #0F766E (brand-700)
        brand: {
          50: '#F0FDFA', 100: '#CCFBF1', 200: '#99F6E4', 300: '#5EEAD4', 400: '#2DD4BF',
          500: '#14B8A6', 600: '#0D9488', 700: '#0F766E', 800: '#115E59', 900: '#134E4A',
        },
        // Secondary: Deep Navy #0F172A
        navy: '#0F172A',
        sidebar: '#0B3B37',
        canvas: '#F8FAFC',
        payable: { DEFAULT: '#DC2626', soft: '#FEF2F2' },
        receivable: { DEFAULT: '#059669', soft: '#ECFDF5' },
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,0.04), 0 1px 3px rgba(15,23,42,0.06)',
        lift: '0 4px 12px rgba(15,23,42,0.08)',
      },
    },
  },
  plugins: [],
};
