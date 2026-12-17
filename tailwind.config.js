/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { display: ['"Bricolage Grotesque"', '-apple-system', 'system-ui', 'sans-serif'] },
      colors: {
        bg: '#380c1b', card: '#511729', card2: '#652238', line: '#6e2a40', line2: '#8a3c55',
        fg: '#f8eef0', muted: '#e0bcc6', faint: '#c497a4',
        accent: '#c8f560', 'accent-ink': '#10220a', good: '#4ade80', warn: '#ffc93c', bad: '#ff8a8a',
        blue: '#2346ff', gold: '#ffc93c', 'gold-ink': '#2a1600', purple: '#6c2bd9', lime: '#c8f560', 'lime-ink': '#10220a',
      },
    },
  },
  plugins: [],
};
