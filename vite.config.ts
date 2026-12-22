import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Books are web pages from strangers. They are shown in frames where scripts are off, and these rules, which
 * the frames inherit, are a second lock. They also stop a book from loading anything from the internet.
 */
const contentRules = (): Plugin => ({
  name: 'content-rules',
  transformIndexHtml: (_, { server }) => {
    const dev = server !== undefined // the dev server adds an inline script and talks over a socket
    const content = [
      "default-src 'self' blob: data:",
      `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ''}`,
      `connect-src 'self' blob: data:${dev ? ' ws:' : ''}`,
      "style-src 'self' 'unsafe-inline' blob:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'none'",
    ].join('; ')
    return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }]
  },
})

export default defineConfig({
  // Relative paths, so the build works at a domain root and under /local-notebook/ alike.
  base: './',
  plugins: [react(), tailwindcss(), contentRules()],
})
