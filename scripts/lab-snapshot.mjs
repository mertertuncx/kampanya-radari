import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { rewardAmountFromText } from '../src/lib/reward-core.js'
import { toTrDate } from '../src/lib/tr-date.js'

function buildInsurerRows(campaigns, companyStats) {
  const statsBySlug = new Map(companyStats
    .filter((stats) => typeof stats?.slug === 'string')
    .map((stats) => [stats.slug, stats]))
  const campaignsBySlug = new Map(campaigns
    .filter(({ slug }) => typeof slug === 'string' && slug.length > 0)
    .map((campaign) => [campaign.slug, campaign]))

  return Array.from(campaignsBySlug.values(), ({ slug, insurer, short }) => {
    const stats = statsBySlug.get(slug)
    return {
      slug,
      insurer,
      short,
      participants: Number.isFinite(stats?.participants) ? stats.participants : null,
      voluntaryFund: Number.isFinite(stats?.voluntaryFund) ? stats.voluntaryFund : null,
      contracts: Number.isFinite(stats?.contracts) ? stats.contracts : null,
    }
  }).sort((a, b) => {
    if (a.participants === b.participants) return 0
    if (a.participants === null) return 1
    if (b.participants === null) return -1
    return b.participants - a.participants
  })
}

export function buildLabSnapshot(payload, insurers, today, logoSlugs, companyStats = []) {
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
      summary: campaign.summary ?? null,
      action: campaign.action ?? null,
      product: campaign.product ?? null,
      title: campaign.title ?? null,
      reward: campaign.reward,
      amount: rewardAmountFromText(campaign.reward) || null,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      sourceUrl: campaign.sourceUrl,
      sourceName: campaign.sourceName,
      logo: logoSlugs.has(campaign.insurerSlug) ? `/logos/${campaign.insurerSlug}.png` : null,
    }))
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))

  return {
    generatedAt: payload.generatedAt,
    count: campaigns.length,
    campaigns,
    insurers: buildInsurerRows(campaigns, companyStats),
  }
}

async function writeLabSnapshot() {
  const [source, officialSource, logoEntries] = await Promise.all([
    readFile(new URL('../src/data/campaigns.generated.json', import.meta.url), 'utf8'),
    readFile(new URL('../src/data/official.generated.json', import.meta.url), 'utf8'),
    readdir(new URL('../public/logos/', import.meta.url), { withFileTypes: true }),
  ])
  const payload = JSON.parse(source)
  if (typeof payload?.generatedAt !== 'string' || !Array.isArray(payload.campaigns)) {
    throw new Error('Invalid generated campaign payload')
  }
  const official = JSON.parse(officialSource)
  const companyStats = Array.isArray(official?.companyStats) ? official.companyStats : []
  const logoSlugs = new Set(logoEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.png'))
    .map((entry) => entry.name.slice(0, -4)))

  const snapshot = buildLabSnapshot(payload, TRACKED_INSURERS, toTrDate(new Date()), logoSlugs, companyStats)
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
