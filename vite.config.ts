/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { mockApi } from './mock/mockApi.ts'

// https://vite.dev/config/
export default defineConfig({
  base: '/jake-sans/',
  // The mock API is a dev/preview server middleware: it never enters the client bundle.
  plugins: [react(), mockApi()],
  // Pre-bundle deps that only lazy chunks import, so the dev server never reloads mid-session.
  optimizeDeps: {
    include: ['@xterm/xterm', '@xterm/addon-fit', 'leaflet', 'marked', 'dompurify'],
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
