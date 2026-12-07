import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Rigenera le icone: npm run generate-pwa-assets
export default defineConfig({
  preset: minimal2023Preset,
  images: ['public/favicon.svg'],
})
