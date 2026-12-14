import { goldDateKey, isGoldDateKey, isGoldPrice, parseGoldWeight } from '../../src/utils/goldPortfolio.js'

const archiveUrl = 'https://gold.hafidznrg.my.id/data/series/ubslifestyle-ubs.json'
const noStore = { 'Cache-Control': 'no-store' }

function archiveQuotes(archive, today) {
  if (archive?.source !== 'ubslifestyle' || archive.brand !== 'ubs' || archive.product !== 'gold_bar'
      || !Array.isArray(archive.fields) || archive.fields.join(',') !== 'date,variant,w,sell,buyback'
      || !Array.isArray(archive.rows)) {
    throw new Error('Unexpected UBS archive format.')
  }

  const days = new Map()
  for (const row of archive.rows) {
    if (!Array.isArray(row)) continue
    const [date, variant, grams, sellPrice, buybackPrice] = row
    if (!isGoldDateKey(date) || date > today || typeof grams !== 'number' || typeof variant !== 'string') continue
    const weight = parseGoldWeight(String(grams))
    const year = variant === '' ? 0 : Number(variant)
    if (weight == null || (variant !== '' && !/^\d{4}$/.test(variant)) || year > Number(date.slice(0, 4))) continue
    if (!isGoldPrice(sellPrice) && !isGoldPrice(buybackPrice)) continue

    if (!days.has(date)) days.set(date, new Map())
    const bars = days.get(date)
    // Prefer the newest production year on that day's board. The older 1 g series has no year.
    if (!bars.has(weight) || bars.get(weight).year < year) bars.set(weight, { year, sellPrice, buybackPrice })
  }

  return [...days].map(([date, bars]) => {
    const buyPriceByWeightMg = {}
    const buybackByWeightMg = {}
    for (const [weight, { sellPrice, buybackPrice }] of bars) {
      if (isGoldPrice(sellPrice)) buyPriceByWeightMg[weight] = sellPrice
      if (isGoldPrice(buybackPrice)) buybackByWeightMg[weight] = buybackPrice
    }
    return { date, buyPriceByWeightMg, buybackByWeightMg, buybackPerGram: buybackByWeightMg[1000] ?? null, source: 'archive', observedAt: null }
  })
}

async function loadAdminDb() {
  const { adminDb } = await import('./_lib/firebase-admin.mjs')
  return adminDb
}

async function readOrImportArchive(db, now) {
  const ref = db.collection('goldMarkets').doc('ubs').collection('archives').doc('ubs-lifestyle')
  const saved = (await ref.get()).data()
  if (saved?.quotes?.length) return saved

  const response = await fetch(archiveUrl, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) throw new Error(`Archive returned HTTP ${response.status}.`)
  const quotes = archiveQuotes(await response.json(), goldDateKey(now))
  if (!quotes.length) throw new Error('No published UBS prices in archive.')

  const archive = { quotes, storedAt: now.toISOString() }
  return db.runTransaction(async (transaction) => {
    const current = (await transaction.get(ref)).data()
    if (current?.quotes?.length) return current
    transaction.set(ref, archive)
    return archive
  })
}

export default async function goldHistory(request, { now = new Date(), getDb = loadAdminDb } = {}) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Metode tidak didukung.' }, { status: 405, headers: { ...noStore, Allow: 'GET' } })
  }

  try {
    const { quotes, storedAt } = await readOrImportArchive(await getDb(), now)
    return Response.json({ quotes, storedAt }, {
      headers: {
        'Cache-Control': 'public, max-age=900',
        'Netlify-CDN-Cache-Control': 'public, max-age=14400, stale-while-revalidate=86400, durable',
      },
    })
  } catch {
    return Response.json({ error: 'Arsip harga UBS belum tersedia.' }, { status: 503, headers: noStore })
  }
}
