import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development the dashboard calls /api/... and Vite forwards it to the FastAPI server.
export default defineConfig({
  plugins: [react()],
  server: {
    fs: { strict: false },
    port: 5173,
    proxy: { '/api': 'http://localhost:8000' },
  },
})
