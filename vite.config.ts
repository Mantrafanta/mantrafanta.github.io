import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icona.svg', 'icona-apple.png'],
      manifest: {
        id: '/',
        name: 'Mantrafanta',
        short_name: 'Mantrafanta',
        description: 'Rose, contratti, trattative e budget della Lega',
        lang: 'it',
        start_url: '/',
        display: 'standalone',
        background_color: '#f3f5f2',
        theme_color: '#f3f5f2',
        icons: [
          { src: 'icona-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icona-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icona-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
})
