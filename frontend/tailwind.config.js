/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        blush: {
          50: '#fdf3f5',
          100: '#fbe6ea',
          200: '#f6cdd6',
          300: '#efa9ba',
          400: '#e57a97',
          500: '#d8517a',
          600: '#c23461',
          700: '#a3264f',
          800: '#872245',
          900: '#73203f',
          950: '#400d20',
        },
        ink: {
          50: '#f6f6f7',
          100: '#e2e2e5',
          200: '#c5c5cb',
          300: '#a1a1aa',
          400: '#7c7c87',
          500: '#61616d',
          600: '#4d4d57',
          700: '#3f3f47',
          800: '#28282e',
          900: '#18181b',
          950: '#0c0c0e',
        },
        cream: '#faf6f2',
      },
      fontFamily: {
        display: ['"Playfair Display"', 'serif'],
        sans: ['"Inter"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 2px 10px 0 rgb(0 0 0 / 0.06)',
        soft: '0 8px 30px rgb(0 0 0 / 0.08)',
      },
    },
  },
  plugins: [],
}
