import { defineConfig } from '@vite-pwa/assets-generator/config'

// Icona per iOS: quadrata e senza margini, altrimenti compare un bordo bianco
export default defineConfig({
  preset: {
    transparent: { sizes: [] },
    maskable: { sizes: [] },
    apple: { sizes: [512], padding: 0 },
    assetName: () => 'apple-touch-icon.png',
    // Senza `quality`, che ridurrebbe i colori e sgranerebbe i bordi
    png: { compressionLevel: 9 },
  },
  images: ['public/icon.svg'],
})
