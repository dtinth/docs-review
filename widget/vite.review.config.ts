// Builds review.js: one classic script, loaded with <script async>.
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: { entry: 'src/review.ts', formats: ['iife'], name: 'DocsReview', fileName: () => 'review.js' },
  },
})
