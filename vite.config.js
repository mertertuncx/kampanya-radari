import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // React çekirdeği ayrı chunk: veri/uygulama değişse de vendor hash'i
        // sabit kalır → dönen ziyaretçi yalnız küçük app chunk'ını indirir.
        // (Vite 8 = Rolldown: obje-form manualChunks yok; codeSplitting kullanılır.)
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
