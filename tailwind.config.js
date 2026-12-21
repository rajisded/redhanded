/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/web/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#08090b',
        panel: '#121318',
        line: 'rgba(235,230,220,0.12)',
        bone: '#ebe6dc',
        mute: '#b7b1a6',
        faint: '#7d776e',
        signal: '#ff3344',
        amberlit: '#e6b15a',
        ok: '#7dcea0',
      },
      fontFamily: {
        sans: ['Outfit', 'Avenir Next', 'Segoe UI', 'sans-serif'],
        serif: ['"Instrument Serif"', 'Iowan Old Style', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 30px 80px rgba(0,0,0,0.35)',
      },
    },
  },
  plugins: [],
};
