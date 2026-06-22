import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Vendor chunk'ları ayrı tutulur: React çekirdeği sabit hash'le döner
        // ziyaretçide cache'lenir; ağır animasyon/WebGL kütüphaneleri bağımsız
        // chunk'lar olur (WebGL lazy yüklenince yalnız gerektiğinde inilir).
        // (Vite 8 = Rolldown: obje-form manualChunks yok; codeSplitting.groups.)
        codeSplitting: {
          groups: [
            {
              name: 'vendor',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: 'motion',
              test: /[\\/]node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
            },
            {
              name: 'gsap',
              test: /[\\/]node_modules[\\/](gsap|@gsap)[\\/]/,
            },
            {
              name: 'ogl',
              test: /[\\/]node_modules[\\/]ogl[\\/]/,
            },
            {
              name: 'three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
            },
            {
              name: 'd3',
              test: /[\\/]node_modules[\\/](d3|d3-[a-z]+|internmap|delaunator|robust-predicates)[\\/]/,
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
