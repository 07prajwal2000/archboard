import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** Files only the AI panel needs. It is optional and needs a network, so they stay out of the precache. */
const aiFiles = new Set<string>()
const findAiFiles: Plugin = {
  name: 'find-ai-files',
  generateBundle(_, bundle) {
    const chunks = Object.values(bundle).flatMap((c) => (c.type === 'chunk' ? [c] : []))
    const isPanel = (file: string) => chunks.some((c) => c.fileName === file && /src[\\/]ai[\\/]panel[\\/]Panel\.tsx$/.test(c.facadeModuleId ?? ''))
    const seen = new Set<string>(), css = new Set<string>()
    const visit = (file: string) => {
      const c = chunks.find((x) => x.fileName === file)
      if (!c || seen.has(file)) return
      seen.add(file)
      for (const next of [...c.imports, ...c.dynamicImports]) if (!isPanel(next)) visit(next)
      c.viteMetadata?.importedCss.forEach((f) => css.add(f))
    }
    for (const c of chunks) if (c.isEntry) visit(c.fileName)
    aiFiles.clear()
    for (const c of chunks) {
      if (seen.has(c.fileName)) continue
      aiFiles.add(c.fileName)
      c.viteMetadata?.importedCss.forEach((f) => !css.has(f) && aiFiles.add(f))
    }
  },
}

// Relative base: the same build works at a domain root and under /<repo>/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    findAiFiles,
    VitePWA({
      registerType: 'autoUpdate',
      // main.tsx registers the worker, so that an embed can leave it out.
      injectRegister: false,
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
        manifestTransforms: [(entries) => ({ manifest: entries.filter((e) => !aiFiles.has(e.url)), warnings: [] })],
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
