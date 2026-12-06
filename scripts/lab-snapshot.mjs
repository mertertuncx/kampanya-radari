import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { rewardAmountFromText } from '../src/lib/reward-core.js'
import { toTrDate } from '../src/lib/tr-date.js'

export function buildLabSnapshot(payload, insurers, today, logoSlugs) {
  const shortNames = new Map(insurers.map(({ slug, short }) => [slug, short]))
  const campaigns = payload.campaigns
    .filter(({ endDate }) => !endDate || endDate >= today)
    .map((campaign) => ({
      id: campaign.id,
      insurer: campaign.insurer,
      slug: campaign.insurerSlug,
      short: shortNames.get(campaign.insurerSlug) ?? campaign.insurer,
      category: campaign.category,
      type: campaign.type,
      name: campaign.name || campaign.title,
      reward: campaign.reward,
      amount: rewardAmountFromText(campaign.reward) || null,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      sourceUrl: campaign.sourceUrl,
      sourceName: campaign.sourceName,
      logo: logoSlugs.has(campaign.insurerSlug) ? `/logos/${campaign.insurerSlug}.png` : null,
    }))
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))

  return { generatedAt: payload.generatedAt, count: campaigns.length, campaigns }
}

async function writeLabSnapshot() {
  const [source, logoEntries] = await Promise.all([
    readFile(new URL('../src/data/campaigns.generated.json', import.meta.url), 'utf8'),
    readdir(new URL('../public/logos/', import.meta.url), { withFileTypes: true }),
  ])
  const payload = JSON.parse(source)
  if (typeof payload?.generatedAt !== 'string' || !Array.isArray(payload.campaigns)) {
    throw new Error('Invalid generated campaign payload')
  }
  const logoSlugs = new Set(logoEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.png'))
    .map((entry) => entry.name.slice(0, -4)))

  const snapshot = buildLabSnapshot(payload, TRACKED_INSURERS, toTrDate(new Date()), logoSlugs)
  await mkdir(new URL('../lab/', import.meta.url), { recursive: true })
  await writeFile(new URL('../lab/data.json', import.meta.url), `${JSON.stringify(snapshot, null, 2)}\n`)
  console.log(`lab/data.json: ${snapshot.count} campaigns`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await writeLabSnapshot()
  } catch (error) {
    console.error(`lab/data.json: ${error.message}`)
    process.exitCode = 1
  }
}
