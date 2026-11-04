// postcss-rtlcss writes the mirrored rules that apply under dir="rtl" (left and right swap, rows run the other way).
export default { plugins: { tailwindcss: {}, 'postcss-rtlcss': {}, autoprefixer: {} } }
