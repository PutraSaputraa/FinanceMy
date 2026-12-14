import { useState } from 'react'
import { ArrowRight, Coins } from 'lucide-react'
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { useFinance } from '../../context/FinanceContext'
import { useTheme } from '../../context/ThemeContext'
import { formatCompact, formatCurrency, formatDateKey } from '../../utils/formatters'
import { formatGoldWeight, goldPortfolioHistory, shiftGoldDateKey } from '../../utils/goldPortfolio'
import { useGoldInvestment } from '../../utils/useGoldInvestment'
import './investments.css'

const DAY_MS = 86_400_000
const tickDate = (time, pattern) => formatDateKey(new Date(time).toISOString().slice(0, 10), pattern)

function GoldTrendChart({ data, market }) {
  const singlePoint = data.length === 1
  const firstTime = data[0].time
  const hasCost = !market && data.some((point) => point.cost != null)
  const seriesName = market ? 'Buyback UBS 1 g' : 'Estimasi nilai jual'

  return <figure className="gold-trend-figure" aria-label={`Grafik ${seriesName}`}>
    <ResponsiveContainer width="100%" height={236}>
      <ComposedChart data={data} margin={{ top: 14, right: 16, bottom: 0, left: 0 }} accessibilityLayer>
        <defs>
          <linearGradient id="gold-value-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--gold-line)" stopOpacity={0.25}/>
            <stop offset="100%" stopColor="var(--gold-line)" stopOpacity={0.02}/>
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--line)"/>
        <XAxis dataKey="time" type="number" scale="time"
          domain={singlePoint ? [firstTime - DAY_MS, firstTime + DAY_MS] : ['dataMin', 'dataMax']}
          ticks={singlePoint ? [firstTime] : undefined}
          tickFormatter={(time) => tickDate(time, 'd MMM')} tickMargin={7}
          tick={{ fontSize: 11, fill: 'var(--muted)' }} minTickGap={30} axisLine={false} tickLine={false}/>
        <YAxis domain={['auto', 'auto']} tickFormatter={(value) => formatCompact(value)} width={49}
          tick={{ fontSize: 11, fill: 'var(--muted)' }} axisLine={false} tickLine={false}/>
        <Tooltip labelFormatter={(time) => tickDate(time)} formatter={(value) => formatCurrency(value)}
          contentStyle={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 10 }}/>
        <Area dataKey="value" name={seriesName} type="linear" baseValue="dataMin" stroke="var(--gold-line)"
          strokeWidth={2.5} fill="url(#gold-value-fill)" dot={singlePoint ? { r: 4 } : false} isAnimationActive={false}/>
        {hasCost && <Line dataKey="cost" name="Modal tercatat" type="stepAfter" stroke="var(--emerald)" strokeWidth={2}
          strokeDasharray="5 4" dot={singlePoint ? { r: 3 } : false} isAnimationActive={false}/>}
      </ComposedChart>
    </ResponsiveContainer>
    <figcaption className="gold-trend-caption">
      <span><i className="gold-trend-swatch"/>{seriesName}</span>
      {hasCost && <span><i className="gold-trend-swatch cost"/>Modal tercatat</span>}
      {singlePoint && <small>Tambahkan harga pada tanggal berbeda untuk melihat pergerakan.</small>}
      {!market && <small>Estimasi berdasarkan harga UBS dan tanggal beli keping yang tercatat saat ini.</small>}
    </figcaption>
  </figure>
}

export default function GoldDashboardCard() {
  const { goldHoldings, goldHoldingsLoading, goldHoldingsError, goldPricesError, isDemo } = useFinance()
  const { hiddenAmounts } = useTheme()
  const { portfolio, prices, date, priceLoading } = useGoldInvestment()
  const [selection, setSelection] = useState(null)
  const [period, setPeriod] = useState('90')
  const { estimate, totalWeightMg, oldestPriceDate } = portfolio
  const hasHoldings = goldHoldings.length > 0
  const market = (selection ?? (hasHoldings ? 'portfolio' : 'market')) === 'market'
  const start = period === 'all' ? '' : shiftGoldDateKey(date, 1 - Number(period))
  const series = market
    ? prices.map((price) => ({ date: price.date, value: price.buybackPerGram }))
    : goldPortfolioHistory(goldHoldings, prices, date)
  const chartData = series.filter((point) => point.date >= start)
    .map((point) => ({ ...point, time: Date.parse(point.date) }))

  let message = 'Catat harga buyback UBS untuk melihat pergerakannya.'
  if (hiddenAmounts) message = 'Grafik disembunyikan sesuai pengaturan nominal.'
  else if (priceLoading || (!market && goldHoldingsLoading)) message = 'Memuat pergerakan investasi...'
  else if (goldPricesError || (!market && goldHoldingsError)) message = 'Data pergerakan belum bisa dimuat.'
  else if (!market && !hasHoldings) message = 'Tambahkan kepemilikan emas untuk melihat pergerakan nilainya.'
  else if (series.length && !chartData.length) message = 'Belum ada harga pada rentang ini.'

  return <section className="card gold-dashboard-card" aria-labelledby="gold-dashboard-title">
    <div className="gold-dashboard-head">
      <span className="gold-dashboard-icon"><Coins size={21} aria-hidden="true"/></span>
      <div className="gold-dashboard-detail">
        <h2 id="gold-dashboard-title">Pergerakan investasi</h2>
        <p>Emas UBS{hasHoldings && ` · ${formatGoldWeight(totalWeightMg)}`}{isDemo && ' · Data demo'}</p>
      </div>
      {hasHoldings && estimate != null && <div className="gold-dashboard-amount">
        <span>Estimasi nilai jual</span><strong>{hiddenAmounts ? 'Rp ••••••••' : formatCurrency(estimate)}</strong>
        {oldestPriceDate && <small>Acuan tertua {formatDateKey(oldestPriceDate)}</small>}
      </div>}
      <Link className="link-inline gold-dashboard-link" to="/investasi/emas">Kelola emas <ArrowRight size={16} aria-hidden="true"/></Link>
    </div>
    <div className="gold-trend-controls">
      <div className="gold-trend-views" role="group" aria-label="Data pergerakan">
        <button type="button" aria-pressed={!market} onClick={() => setSelection('portfolio')}>Portofolio</button>
        <button type="button" aria-pressed={market} onClick={() => setSelection('market')}>Harga UBS 1 g</button>
      </div>
      <select aria-label="Rentang pergerakan investasi" value={period} onChange={(event) => setPeriod(event.target.value)}>
        <option value="30">30 hari</option>
        <option value="90">90 hari</option>
        <option value="all">Semua tanggal</option>
      </select>
    </div>
    {!hiddenAmounts && chartData.length > 0
      ? <GoldTrendChart data={chartData} market={market}/>
      : <p className="gold-trend-empty" role="status">{message}</p>}
  </section>
}
