import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative paths, so the build works at a domain root and under /local-notebook/ alike.
  base: './',
  plugins: [react(), tailwindcss()],
})
