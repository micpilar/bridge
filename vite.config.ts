import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Bridge',
        short_name: 'Bridge',
        description: 'Contract bridge with WJ Mini, bots, and public multiplayer.',
        theme_color: '#0b3b34',
        background_color: '#071a16',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The double-dummy worker is only needed after a match, so keep it out
        // of the initial install and cache it on first use instead.
        globIgnores: ['**/analysis.worker-*.js'],
        navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/analysis\.worker-.*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'bridge-analysis', expiration: { maxEntries: 2 } }
          },
          {
            urlPattern: ({ request }) => request.destination === 'font',
            handler: 'CacheFirst',
            options: { cacheName: 'bridge-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src')
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:7860',
      '/socket.io': {
        target: 'http://localhost:7860',
        ws: true
      }
    }
  },
  build: {
    outDir: 'dist/client',
    sourcemap: false,
    chunkSizeWarningLimit: 1200
  }
});
