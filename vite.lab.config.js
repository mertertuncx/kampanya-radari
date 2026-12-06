import { defineConfig } from 'vite'

// Tasarım yönü laboratuvarı — ana uygulamadan bağımsız, ayrı build (dist-lab).
// Yalnız Pages önizleme dalına yüklenir; canlı siteye girmez.
export default defineConfig({
  root: 'lab',
  publicDir: '../public',
  build: {
    outDir: '../dist-lab',
    emptyOutDir: true,
  },
  server: { host: '127.0.0.1', port: 5181, strictPort: true },
})
