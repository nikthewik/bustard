import { defineConfig } from '@vite-pwa/assets-generator/config'

// Icona per Android, che la ritaglia con forme diverse
export default defineConfig({
  preset: {
    transparent: { sizes: [] },
    maskable: { sizes: [512], padding: 0 },
    apple: { sizes: [] },
    assetName: (_, size) => `maskable-icon-${size.width}x${size.height}.png`,
    // Senza `quality`, che ridurrebbe i colori e sgranerebbe i bordi
    png: { compressionLevel: 9 },
  },
  images: ['public/maskable-icon.svg'],
})
