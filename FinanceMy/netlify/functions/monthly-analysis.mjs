import { kenariCompletion } from './_lib/kenari.mjs'
import { createMonthlyAnalysisHandler } from './_lib/monthly-analysis.mjs'

export default async function handler(request) {
  try {
    const { adminAuth, adminDb } = await import('./_lib/firebase-admin.mjs')
    return createMonthlyAnalysisHandler({
      auth: adminAuth,
      db: adminDb,
      complete: kenariCompletion,
      configured: () => Boolean(process.env.KENARI_API_KEY),
    })(request)
  } catch {
    return new Response(JSON.stringify({ error: 'Layanan analisis belum siap. Hubungi pengelola FinanceMy.' }), {
      status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
}
