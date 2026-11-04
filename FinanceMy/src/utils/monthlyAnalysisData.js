import { buildMonthlyReport, monthOffset } from './assistantReports.js'

export const monthlyAnalysisVersion = 1

function summary({ income, expense, net, count, categories }) {
  const ordered = [...categories].sort((a, b) => a.name.localeCompare(b.name, 'id'))
  const visible = ordered.slice(0, 20).map(({ name, value }) => ({ name: String(name).slice(0, 120), value }))
  if (ordered.length > 20) visible.push({ name: 'Kategori lainnya (gabungan)', value: ordered.slice(20).reduce((sum, item) => sum + item.value, 0) })
  return { income, expense, net, count, categories: visible }
}

export function monthlyAnalysisData(transactions, period) {
  const report = buildMonthlyReport({ transactions }, period)
  return {
    version: monthlyAnalysisVersion,
    period,
    current: summary(report),
    previous: { period: monthOffset(period, -1), ...summary(report.previous) },
  }
}
