/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#090d16', 900: '#0d1320', 850: '#111a2a', 800: '#172235', 700: '#26364d' },
        accent: { 400: '#7dd3fc', 500: '#38bdf8', 600: '#0284c7' }
      },
      boxShadow: { panel: '0 18px 50px rgba(0, 0, 0, 0.22)' }
    }
  },
  plugins: []
};
