import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// "npm run preview:design" builds the same screens on sample data, with no Supabase.
export default defineConfig(({ mode }) => mode === 'demo' ? {
  plugins: [react()], base: './', publicDir: false,
  resolve: { alias: [{ find: /^\.\/db$/, replacement: fileURLToPath(new URL('./src/demo.ts', import.meta.url)) }] },
  build: { outDir: 'dist-preview', rollupOptions: { input: 'preview.html' } },
} : { plugins: [react()], test: { include: ['tests/unit/**/*.test.{ts,tsx}'], env: { TZ: 'America/New_York' } } })
