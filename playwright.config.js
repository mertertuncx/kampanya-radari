import { defineConfig, devices } from '@playwright/test'

// E2E: gerçek production build'i vite preview üzerinden test eder (dev server
// değil — deploy edilen şeyin kendisi). Vitest ile çakışmaz: vitest yalnız
// tests/**/*.test.js toplar, Playwright yalnız tests/e2e/*.spec.js.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:4173',
  },
  webServer: {
    // Doğrudan vite build: prebuild fetch'ini tetiklemez (test verisi = repo verisi)
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'masaustu', use: { ...devices['Desktop Chrome'] } },
    // Dar ekran: toolbar paneli katlanır, aktif-filtre token şeridi devrede
    { name: 'mobil', use: { ...devices['Pixel 7'] } },
  ],
})
