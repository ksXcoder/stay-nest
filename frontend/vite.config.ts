import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development the API and uploaded images are proxied to the FastAPI server,
// so the browser only ever talks to http://localhost:5173.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/uploads': 'http://127.0.0.1:8000',
    },
  },
})
