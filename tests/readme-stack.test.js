import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/* README'nin "Teknoloji" listesi elle yazılıyor; bağımlılık kaldırılınca
   (gsap, @gsap/react, motion — 2026-11) liste geride kaldı. Bu test belgeyi
   package.json'a bağlar: README'de adı geçen her kütüphane gerçekten kurulu
   olmalı, belgelenen "lazy" iddiası da kaynakta tutmalı. */

const ROOT = new URL('../', import.meta.url)
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8')

/**
 * Markdown'da `## <heading>` bölümünün gövdesi (bir sonraki `## ` başlığına kadar).
 * @param {string} md
 * @param {string} heading
 * @returns {string|null} bölüm yoksa null
 */
export function markdownSection(md, heading) {
  const lines = md.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`)
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => /^## /.test(line))
  return (end < 0 ? rest : rest.slice(0, end)).join('\n')
}

/**
 * Belgede adı geçebilecek kütüphaneler → npm paket adı. Desenler büyük/küçük
 * harf duyarlı: `prefers-reduced-motion` içindeki "motion" Motion sayılmasın.
 */
const LIBRARIES = [
  { name: 'React', pattern: /\bReact\b/, pkg: 'react' },
  { name: 'Vite', pattern: /\bVite\b/, pkg: 'vite' },
  { name: 'three.js', pattern: /\bthree\.js\b/, pkg: 'three' },
  { name: 'Lenis', pattern: /\bLenis\b/, pkg: 'lenis' },
  { name: 'GSAP', pattern: /\bGSAP\b|\bgsap\b/, pkg: 'gsap' },
  { name: '@gsap/react', pattern: /@gsap\/react/, pkg: '@gsap/react' },
  { name: 'Motion', pattern: /\bMotion\b/, pkg: 'motion' },
  { name: 'framer-motion', pattern: /\bframer-motion\b|\bFramer Motion\b/, pkg: 'framer-motion' },
  { name: 'd3', pattern: /\bd3\b/, pkg: 'd3' },
  { name: 'ogl', pattern: /\bogl\b/, pkg: 'ogl' },
  { name: 'cheerio', pattern: /\bcheerio\b/, pkg: 'cheerio' },
  { name: 'pdf-parse', pattern: /\bpdf-parse\b/, pkg: 'pdf-parse' },
  { name: 'Playwright', pattern: /\bPlaywright\b/, pkg: '@playwright/test' },
  { name: 'axe', pattern: /\baxe\b/, pkg: '@axe-core/playwright' },
  { name: 'Vitest', pattern: /\bVitest\b/, pkg: 'vitest' },
  { name: 'ESLint', pattern: /\bESLint\b/, pkg: 'eslint' },
]

/**
 * Metinde adı geçen ama `installed` içinde olmayan kütüphaneler.
 * @param {string} text
 * @param {Set<string>} installed
 * @returns {string[]} kurulu olmayan kütüphane adları
 */
export function undeclaredLibraries(text, installed) {
  return LIBRARIES.filter(({ pattern, pkg }) => pattern.test(text) && !installed.has(pkg)).map(
    ({ name }) => name,
  )
}

/** All .js/.jsx/.mjs files under src/ (recursive). */
function sourceFiles(dir = fileURLToPath(new URL('src/', ROOT))) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sourceFiles(full)
    return /\.(jsx?|mjs)$/.test(name) ? [full] : []
  })
}

const pkg = JSON.parse(read('package.json'))
const INSTALLED = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.devDependencies ?? {}),
])
const TECH = markdownSection(read('README.md'), 'Teknoloji')

describe('markdownSection', () => {
  it('returns the body up to the next level-2 heading', () => {
    const md = '# T\n## A\nbir\n### alt\niki\n## B\nüç'
    expect(markdownSection(md, 'A')).toBe('bir\n### alt\niki')
  })

  it('reads to the end when the section is last, and handles CRLF', () => {
    expect(markdownSection('## A\r\nbir\r\niki', 'A')).toBe('bir\niki')
  })

  it('returns null when the heading is missing', () => {
    expect(markdownSection('## A\nbir', 'Teknoloji')).toBeNull()
  })
})

describe('undeclaredLibraries', () => {
  it('flags a library the text names but package.json lacks', () => {
    const text = '**GSAP** + @gsap/react + **Lenis**, **Motion** (gesture/state)'
    expect(undeclaredLibraries(text, new Set(['lenis']))).toEqual(['GSAP', '@gsap/react', 'Motion'])
  })

  it('does not read prefers-reduced-motion as the Motion library', () => {
    expect(undeclaredLibraries('tümü `prefers-reduced-motion` güvenli', new Set())).toEqual([])
  })
})

describe('README "Teknoloji" section matches package.json', () => {
  it('exists and names the real 3D/motion stack', () => {
    expect(TECH).not.toBeNull()
    expect(TECH).toMatch(/\bthree\.js\b/)
    expect(TECH).toMatch(/\bLenis\b/)
    expect(TECH).toMatch(/scroll-driven/)
  })

  it('names only libraries that are actually installed', () => {
    expect(undeclaredLibraries(TECH, INSTALLED)).toEqual([])
  })

  it('backs the "Lenis is lazy" claim: src never imports lenis statically', () => {
    const staticImport = /^\s*import\s[^;]*?from\s+['"]lenis['"]/m
    const offenders = sourceFiles().filter((file) => staticImport.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })
})
