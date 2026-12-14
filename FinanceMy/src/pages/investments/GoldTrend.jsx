import { useId, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useFinance } from '../../context/FinanceContext'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency, formatDateKey } from '../../utils/formatters'
import { formatGoldWeight, goldBuybackHistory, goldBuybackWeights, goldPortfolioHistory, shiftGoldDateKey, UBS_ARCHIVE_PAGE } from '../../utils/goldPortfolio'

const DAY_MS = 86_400_000
const compactPrice = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 3 })
const tickDate = (time, pattern) => formatDateKey(new Date(time).toISOString().slice(0, 10), pattern)

function GoldTrendChart({ data, weight, archiveAvailable, archiveLoading }) {
  const gradientId = useId()
  const singlePoint = data.length === 1
  const firstTime = data[0].time
  const axisDateFormat = data.at(-1).time - firstTime > 365 * DAY_MS ? 'MMM yy' : 'd MMM'
  const market = weight != null
  const hasCost = !market && data.some((point) => point.cost != null)
  const firstValue = data[0].value
  const flat = data.every(({ value, cost }) => value === firstValue && (!hasCost || cost == null || cost === firstValue))
  const padding = Math.ceil(firstValue / 100)
  const seriesName = market ? `Buyback UBS ${formatGoldWeight(weight)} per keping` : 'Estimasi nilai jual'

  return <figure className="gold-trend-figure" aria-label={`Grafik ${seriesName}`}>
    <ResponsiveContainer width="100%" height={236}>
      <ComposedChart data={data} margin={{ top: 14, right: 16, bottom: 0, left: 0 }} accessibilityLayer>
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--gold-line)" stopOpacity={0.25}/>
            <stop offset="100%" stopColor="var(--gold-line)" stopOpacity={0.02}/>
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)"/>
        <XAxis dataKey="time" type="number" scale="time"
          domain={singlePoint ? [firstTime - DAY_MS, firstTime + DAY_MS] : ['dataMin', 'dataMax']}
          ticks={singlePoint ? [firstTime] : undefined}
          tickFormatter={(time) => tickDate(time, axisDateFormat)} tickMargin={7}
          tick={{ fontSize: 11, fill: 'var(--muted)' }} minTickGap={30} axisLine={false} tickLine={false}/>
        <YAxis domain={flat ? [firstValue - padding, firstValue + padding] : ['auto', 'auto']}
          ticks={flat ? [firstValue] : undefined} tickFormatter={(value) => compactPrice.format(value)} width={58}
          tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false}/>
        <Tooltip labelFormatter={(time) => tickDate(time)} formatter={(value) => formatCurrency(value)}
          contentStyle={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 10 }}/>
        <Area dataKey="value" name={seriesName} type="linear" baseValue="dataMin" stroke="var(--gold-line)"
          strokeWidth={2.5} fill={`url(#${gradientId})`} dot={singlePoint ? { r: 4 } : false} isAnimationActive={false}/>
        {hasCost && <Line dataKey="cost" name="Modal tercatat" type="stepAfter" stroke="var(--emerald)" strokeWidth={2}
          strokeDasharray="5 4" dot={singlePoint ? { r: 3 } : false} isAnimationActive={false}/>}
      </ComposedChart>
    </ResponsiveContainer>
    <figcaption className="gold-trend-caption">
      <span><i className="gold-trend-swatch"/>{seriesName}</span>
      {hasCost && <span><i className="gold-trend-swatch cost"/>Modal tercatat</span>}
      {market && <span>{data.length} tanggal harga</span>}
      {archiveAvailable && <small>Arsip UBS Lifestyle dari <a href={UBS_ARCHIVE_PAGE} target="_blank" rel="noreferrer">Momen Emas</a>.</small>}
      {singlePoint && <small>{archiveLoading ? 'Memuat arsip harga UBS...' : 'Pergerakan mulai terlihat setelah harga pada tanggal berikutnya tersimpan.'}</small>}
      {!market && <small>Estimasi berdasarkan harga UBS dan tanggal beli keping yang tercatat saat ini.</small>}
    </figcaption>
  </figure>
}

export default function GoldTrend({ investment, marketOnly = false }) {
  const { goldHoldings, goldHoldingsLoading, goldHoldingsError, goldPricesError } = useFinance()
  const { hiddenAmounts } = useTheme()
  const { prices, date, priceLoading, archiveAvailable, archiveLoading, archiveError } = investment
  const [selection, setSelection] = useState(null)
  const [period, setPeriod] = useState('90')
  const [selectedWeight, setSelectedWeight] = useState(null)
  const hasHoldings = goldHoldings.length > 0
  const market = marketOnly || (selection ?? (hasHoldings ? 'portfolio' : 'market')) === 'market'
  const weights = market ? goldBuybackWeights(prices) : []
  const holdingWeight = marketOnly ? goldHoldings.find((holding) => weights.includes(holding.weightMg))?.weightMg : null
  const weight = weights.includes(selectedWeight) ? selectedWeight : holdingWeight ?? 1000
  const start = period === 'all' ? '' : shiftGoldDateKey(date, 1 - Number(period))
  const series = market ? goldBuybackHistory(prices, weight) : goldPortfolioHistory(goldHoldings, prices, date)
  const chartData = series.filter((point) => point.date >= start)
    .map((point) => ({ ...point, time: Date.parse(point.date) }))

  let message = 'Grafik akan muncul setelah harga buyback UBS tersimpan.'
  if (hiddenAmounts) message = 'Grafik disembunyikan sesuai pengaturan nominal.'
  else if (priceLoading || archiveLoading || (!market && goldHoldingsLoading)) message = 'Memuat grafik...'
  else if (goldPricesError || (!market && goldHoldingsError)) message = 'Data pergerakan belum bisa dimuat.'
  else if (!market && !hasHoldings) message = 'Tambahkan kepemilikan emas untuk melihat pergerakan nilainya.'
  else if (archiveError) message = 'Arsip harga UBS belum bisa dimuat. Muat ulang untuk mencoba lagi.'
  else if (series.length) message = 'Belum ada harga pada rentang ini.'

  return <>
    <div className="gold-trend-controls">
      {!marketOnly && <div className="gold-trend-views" role="group" aria-label="Data pergerakan">
        <button type="button" aria-pressed={!market} onClick={() => setSelection('portfolio')}>Portofolio</button>
        <button type="button" aria-pressed={market} onClick={() => setSelection('market')}>Harga UBS</button>
      </div>}
      <div className="gold-trend-filters">
        {market && <label>Berat per keping <select value={weight} onChange={(event) => setSelectedWeight(Number(event.target.value))}>
          {weights.map((option) => <option key={option} value={option}>{formatGoldWeight(option)}</option>)}
        </select></label>}
        <select aria-label="Rentang grafik" value={period} onChange={(event) => setPeriod(event.target.value)}>
          <option value="30">30 hari</option>
          <option value="90">90 hari</option>
          <option value="all">Semua tanggal</option>
        </select>
      </div>
    </div>
    {!hiddenAmounts && chartData.length > 0
      ? <GoldTrendChart data={chartData} weight={market ? weight : null} archiveAvailable={archiveAvailable} archiveLoading={archiveLoading}/>
      : <p className="gold-trend-empty" role="status">{message}</p>}
    {!hiddenAmounts && chartData.length > 0 && archiveError && <p className="gold-trend-empty" role="status">Arsip harga UBS belum bisa dimuat.</p>}
  </>
}
