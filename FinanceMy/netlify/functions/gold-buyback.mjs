import { readGoldMarket } from './_lib/gold-market.mjs'

const noStore = { 'Cache-Control': 'no-store' }

async function readStoredPrices() {
  const { adminDb } = await import('./_lib/firebase-admin.mjs')
  return readGoldMarket(adminDb)
}

export default async function goldBuyback(request, {
  apiKey = process.env.UBS_ZAPI_API_KEY, readPrices = readStoredPrices,
} = {}) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Metode tidak didukung.' }, {
      status: 405, headers: { ...noStore, Allow: 'GET' },
    })
  }
  if (!apiKey?.trim()) return Response.json({ configured: false, quote: null, quotes: [] }, { headers: noStore })

  try {
    const { quotes, syncStatus } = await readPrices()
    return Response.json({ configured: true, quote: quotes[0] ?? null, quotes, syncStatus }, {
      headers: {
        'Cache-Control': 'public, max-age=60',
        'Netlify-CDN-Cache-Control': 'public, max-age=300, stale-while-revalidate=60, durable',
      },
    })
  } catch {
    return Response.json({ configured: true, error: 'Harga UBS belum tersedia.' }, {
      status: 503, headers: noStore,
    })
  }
}
