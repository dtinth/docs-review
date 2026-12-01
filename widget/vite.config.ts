// Builds the sign-in popup page. review.js is built by vite.review.config.ts.
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { rollupOptions: { input: { signin: 'signin.html' } } },
  server: { port: 5173 },
})
