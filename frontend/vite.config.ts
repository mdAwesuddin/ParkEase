import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: false,
      },
      '/uploads': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: false,
      },
      '/socket.io': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: false,
        ws: true,
      },
    },
  },
})
