import { ArrowRight, Coins } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageTitle from '../../components/common/PageTitle'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency } from '../../utils/formatters'
import { formatGoldWeight } from '../../utils/goldPortfolio'
import { useGoldInvestment } from '../../utils/useGoldInvestment'
import './investments.css'

export default function InvestmentsPage() {
  const { hiddenAmounts } = useTheme()
  const { portfolio } = useGoldInvestment()
  const assets = [{
    name: 'Emas UBS',
    description: portfolio.items.length ? formatGoldWeight(portfolio.totalWeightMg) : 'Emas batangan fisik',
    icon: Coins,
    path: '/investasi/emas',
    value: portfolio.items.length ? portfolio.estimate : null,
  }]

  return <>
    <PageTitle title="Investasi"/>
    <section className="investment-assets" aria-label="Jenis investasi">
      {assets.map(({ name, description, icon: Icon, path, value }) => <Link key={path} to={path} className="card investment-asset">
        <div className="investment-asset-heading">
          <span className="gold-dashboard-icon"><Icon size={22} aria-hidden="true"/></span>
          <div><h2>{name}</h2><p>{description}</p></div>
          <ArrowRight className="investment-asset-arrow" size={19} aria-hidden="true"/>
        </div>
        {value != null && <div className="investment-asset-value"><span>Estimasi nilai jual</span>
          <strong>{hiddenAmounts ? 'Rp ••••••••' : formatCurrency(value)}</strong>
        </div>}
      </Link>)}
    </section>
  </>
}
