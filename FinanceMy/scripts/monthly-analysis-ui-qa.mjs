import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
let requests = []
let result = { status: 'missing' }
let delay = false
let fail = false
let release
const answer = { status: 'ready', text: 'Kondisi bulan ini\nArus kas bulan ini positif.\n\nPola pengeluaran\nMakan merupakan kategori terbesar.\n\nLangkah berikutnya\nTinjau pengeluaran rutin dan tetapkan batas belanja.', generatedAt: '2026-10-03T03:00:00Z' }

try {
  await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Lihat dashboard demo', exact: true }).click()
  await page.waitForURL('**/dashboard')
  await page.locator('.side-nav a[href="/laporan"]').click()
  await page.getByRole('button', { name: 'Buka pratinjau', exact: true }).click()
  await page.getByText('Mode demo tidak memanggil AI.', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Analisis dengan AI', exact: true }).count(), 0)

  // This isolated browser substitutes auth-bound service and demo gate only for mocked authenticated UI states.
  await page.route('**/src/pages/reports/MonthlyAnalysis.jsx*', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    assert.ok(body.includes('Boolean(user?.isDemo)'))
    await route.fulfill({ response, body: body.replace('Boolean(user?.isDemo)', 'false') })
  })
  await page.route('**/src/services/monthlyAnalysisService.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: `export async function requestMonthlyAnalysis(period, { generate = false, signal } = {}) {
    const response = await fetch('/.netlify/functions/monthly-analysis?period=' + period, { method: generate ? 'POST' : 'GET', signal });
    const body = await response.json(); if (!response.ok) throw new Error(body.error); return body;
  }` }))
  await page.route('**/.netlify/functions/monthly-analysis*', async (route) => {
    requests.push({ method: route.request().method(), period: new URL(route.request().url()).searchParams.get('period') })
    if (route.request().method() === 'POST' && delay) await new Promise((resolve) => { release = resolve })
    if (fail) return route.fulfill({ status: 502, json: { error: 'Kenari sedang tidak tersedia.' } })
    return route.fulfill({ json: route.request().method() === 'POST' ? answer : result })
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Buka pratinjau', exact: true }).click()
  await page.getByText('Belum ada analisis AI untuk bulan ini.', { exact: true }).waitFor()
  assert.equal(requests.filter((item) => item.method === 'POST').length, 0)
  await page.getByRole('button', { name: 'Analisis dengan AI', exact: true }).click()
  await page.locator('.monthly-ai-result').waitFor()
  assert.equal(await page.locator('.monthly-ai-result').textContent(), answer.text)
  assert.equal(requests.filter((item) => item.method === 'POST').length, 1)

  await page.getByRole('button', { name: 'Ganti tema', exact: true }).click()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.locator('.monthly-ai-result').isVisible(), true)
  await page.getByRole('button', { name: 'Ganti tema', exact: true }).click()

  await page.evaluate(() => localStorage.setItem('financemy-hide-amounts', 'true'))
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Buka pratinjau', exact: true }).click()
  await page.getByText('Tampilkan nominal untuk membaca atau membuat analisis AI.', { exact: true }).waitFor()
  assert.equal(await page.locator('.monthly-ai-result').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Salin teks laporan', exact: true }).isDisabled(), true)
  await page.evaluate(() => localStorage.setItem('financemy-hide-amounts', 'false'))
  result = answer
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Buka pratinjau', exact: true }).click()
  await page.locator('.monthly-ai-result').waitFor()
  assert.equal(requests.filter((item) => item.method === 'POST').length, 1)

  const month = page.locator('.monthly-preview-controls input[type="month"]')
  result = { ...answer, status: 'stale', text: 'OUTDATED CONTENT' }
  await month.fill('2026-08')
  await page.getByRole('button', { name: 'Perbarui analisis AI', exact: true }).waitFor()
  assert.equal(await page.getByText('OUTDATED CONTENT', { exact: true }).count(), 0)
  fail = true
  await page.getByRole('button', { name: 'Perbarui analisis AI', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Kenari sedang tidak tersedia.' }).waitFor()
  fail = false
  await page.getByRole('button', { name: 'Coba analisis lagi', exact: true }).click()
  await page.locator('.monthly-ai-result').waitFor()

  result = { status: 'missing' }
  await month.fill('2026-07')
  await page.getByRole('button', { name: 'Analisis dengan AI', exact: true }).waitFor()
  delay = true
  await page.getByRole('button', { name: 'Analisis dengan AI', exact: true }).click()
  await page.getByText('Myoui sedang menganalisis laporanmu…', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Menganalisis…', exact: true }).isDisabled(), true)
  result = { status: 'empty' }
  await month.fill('2026-06')
  await page.getByText('Belum ada transaksi arus kas pada bulan ini.', { exact: false }).last().waitFor()
  release()
  await page.waitForLoadState('networkidle')
  assert.equal(await page.locator('.monthly-ai-result').count(), 0)
  delay = false
  result = answer
  await month.fill('2026-05')
  await page.locator('.monthly-ai-result').waitFor()
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.locator('.monthly-ai').scrollIntoViewIfNeeded()
    const layout = await page.locator('.monthly-ai').evaluate((panel) => ({ right: panel.getBoundingClientRect().right, width: innerWidth, documentWidth: document.documentElement.scrollWidth }))
    assert.ok(layout.right <= layout.width + 1)
    assert.ok(layout.documentWidth <= layout.width)
  }
  await page.getByRole('button', { name: 'Lihat rincian bulanan', exact: true }).click()
  await page.getByRole('button', { name: 'Tutup rincian', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS: demo guard, explicit generation, saved cache, stale data, privacy, errors/retry, loading, month-switch race, dark theme and 320/390/768/1440px layouts. All AI responses mocked; no paid calls or production writes.')
} finally {
  await browser.close()
}
