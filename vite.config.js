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

// Chunk boyutu uyarısı. three.js (WebGL 3D sahne) LAZY bir chunk'tır (~529 kB
// min / ~132 kB gz): ilk yüklemede inmez (modulepreload yok), yalnız 3D bölüm
// açılınca dinamik import edilir → eager bütçenin DIŞINDADIR. three yalnız adlandırılmış
// import'larla (tree-shaken: AnimationMixer/ObjectLoader/Audio/… pakette yok) gelir;
// kalan kütle WebGLRenderer + tüm ShaderLib program metinleri — güvenle küçültülemez.
// Vite'in genel sınırı yalnız onun için biraz üstüne çekilir; DİĞER her chunk için
// varsayılan 500 kB uyarısı chunkBudgetGuard ile aynen korunur.
const THREE_CHUNK = 'three'
const THREE_CHUNK_LIMIT_KB = 540
const DEFAULT_CHUNK_LIMIT_KB = 500

function chunkBudgetGuard() {
  return {
    name: 'chunk-budget-guard',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk' || out.name === THREE_CHUNK) continue
        const kb = new TextEncoder().encode(out.code).length / 1000 // reporter gibi bayt
        if (kb > DEFAULT_CHUNK_LIMIT_KB) {
          this.warn(`${out.fileName} ${kb.toFixed(1)} kB > ${DEFAULT_CHUNK_LIMIT_KB} kB (yalnız lazy three bu sınırı aşabilir)`)
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), kampanyaRss(), chunkBudgetGuard()],
  build: {
    chunkSizeWarningLimit: THREE_CHUNK_LIMIT_KB,
    rollupOptions: {
      output: {
        // Vendor chunk'ları ayrı tutulur: React çekirdeği sabit hash'le döner
        // ziyaretçide cache'lenir; ağır WebGL (three) ve yumuşak kaydırma (lenis)
        // bağımsız chunk'lar olur (lazy yüklenince yalnız gerektiğinde inilir).
        // (Vite 8 = Rolldown: obje-form manualChunks yok; codeSplitting.groups.)
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
            },
            {
              name: 'lenis',
              test: /[\\/]node_modules[\\/]lenis[\\/]/,
            },
          ],
        },
      },
    },
  },
})
