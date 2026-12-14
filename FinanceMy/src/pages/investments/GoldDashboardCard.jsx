import { ArrowRight, Coins } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useFinance } from '../../context/FinanceContext'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency, formatDateKey } from '../../utils/formatters'
import { formatGoldWeight } from '../../utils/goldPortfolio'
import { useGoldInvestment } from '../../utils/useGoldInvestment'
import GoldTrend from './GoldTrend'
import './investments.css'

export default function GoldDashboardCard() {
  const { isDemo } = useFinance()
  const { hiddenAmounts } = useTheme()
  const investment = useGoldInvestment()
  const { estimate, items, totalWeightMg, oldestPriceDate } = investment.portfolio
  const hasHoldings = items.length > 0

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
    <GoldTrend investment={investment}/>
  </section>
}
