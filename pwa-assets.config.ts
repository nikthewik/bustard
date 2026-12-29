import { defineConfig } from '@vite-pwa/assets-generator/config'

// Icone con gli angoli arrotondati. `npm run generate-pwa-assets` rigenera queste e quelle di iOS e Android
export default defineConfig({
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [] },
    apple: { sizes: [] },
    assetName: (_, size) => `pwa-${size.width}x${size.height}.png`,
    // Senza `quality`, che ridurrebbe i colori e sgranerebbe i bordi
    png: { compressionLevel: 9 },
  },
  images: ['public/favicon.svg'],
})
