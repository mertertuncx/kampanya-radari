import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { renderRss } from './scripts/rss.mjs'

const CAMPAIGNS_JSON = new URL('./src/data/campaigns.generated.json', import.meta.url)

// RSS her build'de commit'li kampanya verisinden üretilir (deploy yolu
// `npx vite build` prebuild'i atladığından besleme eskiden sayfayla ayrışıyordu).
// Veri yoksa besleme atlanır — build ASLA kırılmaz.
function kampanyaRss() {
  return {
    name: 'kampanya-rss',
    apply: 'build',
    generateBundle() {
      let payload
      try {
        payload = JSON.parse(readFileSync(CAMPAIGNS_JSON, 'utf8'))
      } catch (err) {
        this.warn(`rss.xml üretilmedi: ${err?.message || err}`)
        return
      }
      this.emitFile({ type: 'asset', fileName: 'rss.xml', source: renderRss(payload) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), kampanyaRss()],
  build: {
    rollupOptions: {
      output: {
        // React çekirdeği ayrı vendor chunk'ı: sabit hash'le döner ziyaretçide cache'lenir.
        // (Vite 8 = Rolldown: obje-form manualChunks yok; codeSplitting.groups.)
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
})
