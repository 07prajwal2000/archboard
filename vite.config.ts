import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Relative base: the same build works at a domain root and under /<repo>/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: {
        name: 'Archboard',
        short_name: 'Archboard',
        description: 'System design canvas for software engineers',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#121316',
        theme_color: '#2f5fe0',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
        file_handlers: [
          {
            action: './',
            accept: {
              'application/x-archboard': ['.archb'],
            },
          },
          {
            action: './',
            accept: {
              'application/json': ['.json'],
            },
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,wasm}'],
        globIgnores: ['clouds/*.json'],
        cleanupOutdatedCaches: true,
        // In the worker itself: pages already open run old code that cannot send SKIP_WAITING.
        skipWaiting: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /\/clouds\/(?:aws|azure|gcp)\.json$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'archboard-cloud-icons',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
})
