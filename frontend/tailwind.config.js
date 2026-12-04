/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17212B',
        mist: '#F3F5F8',
        brand: {
          50: '#EEF1F9',
          100: '#DAE1F2',
          200: '#B7C3E4',
          500: '#3D55A3',
          600: '#2F4485',
          700: '#25356A',
          800: '#1C2850',
          900: '#131B38',
        },
        accent: {
          300: '#FAD27A',
          400: '#F7B733',
          500: '#F4A300',
          600: '#C98400',
        },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
