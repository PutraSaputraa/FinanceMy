import { synchronizeGoldMarket } from './_lib/gold-market.mjs'

export const config = { schedule: '0 10 * * *' }

export default async function goldBuybackSync() {
  const apiKey = process.env.UBS_ZAPI_API_KEY?.trim()
  if (!apiKey) return

  try {
    const { adminDb } = await import('./_lib/firebase-admin.mjs')
    const quote = await synchronizeGoldMarket(adminDb, apiKey)
    console.info(quote ? `Harga UBS tersimpan untuk ${quote.date}.` : 'Sinkronisasi UBS sudah berjalan hari ini.')
  } catch (error) {
    console.error('Sinkronisasi buyback UBS gagal.', error.providerStatus ? `Zapi HTTP ${error.providerStatus}` : error.code || error.name)
    return new Response(null, { status: 503 })
  }
}
