/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        grouped: v('grouped'),
        card: v('card'),
        card2: v('card2'),
        label: v('label'),
        secondary: v('secondary'),
        tertiary: v('tertiary'),
        separator: v('separator'),
        fill: v('fill'),
        accent: v('accent'),
        danger: v('danger'),
        warn: v('warn'),
        success: v('success'),
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', '"Segoe UI"', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
