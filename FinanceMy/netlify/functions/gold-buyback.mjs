import { goldDateKey, isGoldBuybackQuote } from '../../src/utils/goldPortfolio.js'

const UBS_PRICE_URL = 'https://api.zapi.ink/v1/finance:ubs/price?denomination=1'
const noStore = { 'Cache-Control': 'no-store' }

export default async function goldBuyback(request, { apiKey = process.env.UBS_ZAPI_API_KEY } = {}) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Metode tidak didukung.' }, {
      status: 405, headers: { ...noStore, Allow: 'GET' },
    })
  }
  if (!apiKey) return Response.json({ configured: false, quote: null }, { headers: noStore })

  try {
    const response = await fetch(UBS_PRICE_URL, {
      headers: { Accept: 'application/json', 'x-api-key': apiKey },
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) throw new Error('Harga UBS tidak tersedia.')
    const { data } = await response.json()
    if (data?.provider !== 'ubs' || data.currency !== 'IDR' || !Array.isArray(data.items)) {
      throw new Error('Sumber harga tidak valid.')
    }

    const now = new Date()
    const item = data.items.find((price) => price?.weightGram === 1)
    const quote = {
      date: data.asOf,
      buybackPerGram: item?.buybackPrice,
      source: 'feed',
      observedAt: now.toISOString(),
    }
    if (!isGoldBuybackQuote(quote) || quote.date > goldDateKey(now)) throw new Error('Harga UBS tidak valid.')

    return Response.json({ configured: true, quote }, {
      headers: {
        'Cache-Control': 'public, max-age=300',
        'Netlify-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=300, durable',
      },
    })
  } catch {
    return Response.json({ configured: true, error: 'Harga UBS belum tersedia.' }, {
      status: 503, headers: noStore,
    })
  }
}
