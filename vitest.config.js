import { defineConfig } from 'vitest/config'

// Ayrı config (vite.config.js'e dokunmaz): testler saf Node ortamında koşar —
// jsdom/globals bilinçli olarak YOK (test edilenler saf fonksiyonlar; bileşen
// testleri eklendiği gün jsdom ayrıca gelir). Testler vitest'ten açık import
// kullanır (globals:true eslint no-undef ile çatışırdı).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})
