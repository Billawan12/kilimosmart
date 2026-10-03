/** Design tokens. See docs/wireframes.md for how they are used. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ground: '#F3F6F5',   // page background, cool off-white
        surface: '#FFFFFF',  // panels and tables
        line: '#D3DCD9',     // borders and dividers
        ink: '#1A1B3A',      // body text, shared with the landing page
        night: '#1A1B3A',    // dark panels and sidebar
        terracotta: '#8B3A1F', // brand accent, never used for alerts
        muted: '#4A5568',    // secondary text (7:1 on ground)
        river: { DEFAULT: '#0E7490', dark: '#0B5F77', soft: '#E0F0F4' },
        critical: { DEFAULT: '#A63D2F', soft: '#F8E6E2' },
        warn: { DEFAULT: '#7A5200', soft: '#FBF0D6' },
        ok: { DEFAULT: '#2D6B45', soft: '#E1F0E7' },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
