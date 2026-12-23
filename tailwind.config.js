/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { display: ['Gabarito', '-apple-system', 'system-ui', 'sans-serif'] },
      colors: {
        // Coucher de soleil : nuit bleue, corail et ambre
        bg: '#0b2438', card: '#143a54', card2: '#1c4a68', line: '#265a7a', line2: '#3a7497',
        fg: '#fff6ea', muted: '#bfd6e4', faint: '#9dbccf',
        accent: '#ffb03a', 'accent-ink': '#2b1500', good: '#6fe0b0', warn: '#ffd45c', bad: '#ff9a8a',
        amber: '#ffb03a', 'amber-ink': '#2b1500', coral: '#c93e2a', mint: '#7fe0c8', 'mint-ink': '#06302a',
      },
    },
  },
  plugins: [],
};
