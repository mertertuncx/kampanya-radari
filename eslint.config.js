import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default [
  {
    ignores: [
      'dist',
      'dist-ssr',
      'node_modules',
      // ESLint 9 flat config yalnız node_modules/.git'i varsayılan yok sayar;
      // repo kökünde yaşayan yardımcı klasörler kaynak kod değildir:
      '.claude/**', // worktree kopyaları + ajan yapılandırması
      '.social-chrome-profile/**', // IG oturumlu debug Chrome profili
      '.wrangler/**',
      'newdesign/**',
      'test-results/**',
      'playwright-report/**',
      'shots/**',
      'screenshots/**',
      'docs/**',
      'dist-lab/**',
    ],
  },

  // App + scripts: base rules
  {
    files: ['**/*.{js,jsx,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },

  // Project convention: no console.* in shipped source (scripts/ may log)
  {
    files: ['src/**/*.{js,jsx}'],
    rules: { 'no-console': 'error' },
  },
]
