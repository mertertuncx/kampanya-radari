#!/usr/bin/env node
/**
 * RSS beslemesini stdout'a basar (inceleme/hata ayıklama için):
 *   node scripts/build-rss.mjs > feed.xml
 * Yayındaki `rss.xml` her `vite build`'de vite.config.js eklentisiyle aynı saf
 * üreticiden (scripts/rss.mjs) üretilir — bu betik dist'e/public'e YAZMAZ.
 */
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderRss } from './rss.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = resolve(ROOT, 'src/data/campaigns.generated.json')

try {
  process.stdout.write(renderRss(JSON.parse(await readFile(SRC, 'utf8'))))
} catch (err) {
  console.error('rss:', err?.message || err)
  process.exitCode = 1
}
