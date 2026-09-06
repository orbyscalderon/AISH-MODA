/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: '#0f1115',
          50: '#f6f7f8',
          100: '#eceef1',
          200: '#d5d9e0',
          300: '#aab1bd',
          400: '#7c8494',
          500: '#5b6472',
          600: '#454c58',
          700: '#333844',
          800: '#22262f',
          900: '#181b22',
          950: '#0f1115',
        },
        accent: {
          DEFAULT: '#4f6bff',
          50: '#eef1ff',
          100: '#dfe4ff',
          200: '#c1caff',
          300: '#9aa8ff',
          400: '#7484ff',
          500: '#4f6bff',
          600: '#3a4fe0',
          700: '#2d3db3',
          800: '#242f86',
          900: '#1c2566',
        },
      },
      fontSize: {
        xxs: ['0.6875rem', { lineHeight: '1rem' }],
      },
      boxShadow: {
        panel: '0 1px 2px 0 rgb(0 0 0 / 0.04), 0 1px 3px 0 rgb(0 0 0 / 0.06)',
      },
    },
  },
  plugins: [],
};
