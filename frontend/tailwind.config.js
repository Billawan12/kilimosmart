/** Design tokens. See docs/wireframes.md for how they are used. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Every colour is a CSS variable (see index.css) so the dark theme can swap them. Opacity modifiers such as border-river/50 still work.
        ground: 'rgb(var(--c-ground) / <alpha-value>)',   // page background, cool off-white
        surface: 'rgb(var(--c-surface) / <alpha-value>)', // panels and tables
        line: 'rgb(var(--c-line) / <alpha-value>)',       // borders and dividers
        edge: 'rgb(var(--c-edge) / <alpha-value>)',       // form field borders
        ink: 'rgb(var(--c-ink) / <alpha-value>)',         // body text
        night: '#1A1B3A',      // the sidebar and other dark panels: the same in both themes
        terracotta: 'rgb(var(--c-terracotta) / <alpha-value>)', // brand accent, never used for alerts
        muted: 'rgb(var(--c-muted) / <alpha-value>)',     // secondary text
        gold: { DEFAULT: 'rgb(var(--c-gold) / <alpha-value>)', soft: 'rgb(var(--c-gold-soft) / <alpha-value>)' },
        lcd: { DEFAULT: '#C3CFA0', ink: '#15221E' },     // the farmer's phone screen, as on the landing page
        river: { DEFAULT: 'rgb(var(--c-river) / <alpha-value>)', dark: 'rgb(var(--c-river-dark) / <alpha-value>)', soft: 'rgb(var(--c-river-soft) / <alpha-value>)' },
        critical: { DEFAULT: 'rgb(var(--c-critical) / <alpha-value>)', soft: 'rgb(var(--c-critical-soft) / <alpha-value>)' },
        warn: { DEFAULT: 'rgb(var(--c-warn) / <alpha-value>)', soft: 'rgb(var(--c-gold-soft) / <alpha-value>)' },
        ok: { DEFAULT: 'rgb(var(--c-ok) / <alpha-value>)', soft: 'rgb(var(--c-ok-soft) / <alpha-value>)' },
      },
      boxShadow: { lift: '0 1px 0 rgba(26,27,58,.04), 0 8px 24px -12px rgba(26,27,58,.18)' },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Arabic', 'system-ui', 'sans-serif'],
        display: ['Fraunces', 'Noto Sans Arabic', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
