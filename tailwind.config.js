import prelinePlugin from 'preline/plugin';
import formsPlugin from '@tailwindcss/forms';

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "./node_modules/preline/dist/*.js",
  ],
  theme: {
    extend: {
      spacing: {
        '4.5': '1.125rem',
      },
    },
  },
  plugins: [
    formsPlugin,
    prelinePlugin,
  ],
}
