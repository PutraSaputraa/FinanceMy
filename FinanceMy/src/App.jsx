import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import AppLayout from './components/layout/AppLayout'
import brandLogo from './assets/financemy-logo-mark.png'
import './App.css'
import './premium.css'
import './mobile.css'

const LandingPage = lazy(() => import('./pages/landing/LandingPage'))
const AuthPage = lazy(() => import('./pages/auth/AuthPage'))
const OnboardingPage = lazy(() => import('./pages/auth/OnboardingPage'))
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'))
const TransactionsPage = lazy(() => import('./pages/transactions/TransactionsPage'))
const AccountsPage = lazy(() => import('./pages/accounts/AccountsPage'))
const InvestmentsPage = lazy(() => import('./pages/investments/InvestmentsPage'))
const GoldInvestmentPage = lazy(() => import('./pages/investments/GoldInvestmentPage'))
const BudgetsPage = lazy(() => import('./pages/budgets/BudgetsPage'))
const RecurringPage = lazy(() => import('./pages/recurring/RecurringPage'))
const GoalsPage = lazy(() => import('./pages/goals/GoalsPage'))
const DebtsPage = lazy(() => import('./pages/debts/DebtsPage'))
const ReportsPage = lazy(() => import('./pages/reports/ReportsPage'))
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage'))
const AdminPage = lazy(() => import('./pages/admin/AdminPage'))

function LoadingScreen() { return <div className="loading-screen"><div className="brand-loader"><img src={brandLogo} alt=""/></div><span>Menyiapkan FinanceMy...</span></div> }
function Protected({ children }) { const { user, loading } = useAuth(); if (loading) return <LoadingScreen/>; return user ? children : <Navigate to="/login" replace/> }

function LoginRoute() {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen/>
  return user ? <Navigate to="/dashboard" replace/> : <AuthPage mode="login"/>
}

function HomeRoute() {
  const { user, loading } = useAuth()
  const installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
  if (!installed) return <LandingPage/>
  if (loading) return <LoadingScreen/>
  return <Navigate to={user ? '/dashboard' : '/login'} replace/>
}

export default function App() {
  return <Suspense fallback={<LoadingScreen/>}><Routes>
    <Route path="/" element={<HomeRoute/>}/>
    <Route path="/login" element={<LoginRoute/>}/>
    <Route path="/register" element={<Navigate to="/login" replace/>}/>
    <Route path="/lupa-password" element={<AuthPage mode="forgot"/>}/>
    <Route path="/admin" element={<AdminPage/>}/>
    <Route path="/onboarding" element={<Protected><OnboardingPage/></Protected>}/>
    <Route element={<Protected><AppLayout/></Protected>}>
      <Route path="/dashboard" element={<DashboardPage/>}/>
      <Route path="/transaksi" element={<TransactionsPage/>}/>
      <Route path="/akun" element={<AccountsPage/>}/>
      <Route path="/investasi" element={<InvestmentsPage/>}/>
      <Route path="/investasi/emas" element={<GoldInvestmentPage/>}/>
      <Route path="/budget" element={<BudgetsPage/>}/>
      <Route path="/rutin" element={<RecurringPage/>}/>
      <Route path="/target" element={<GoalsPage/>}/>
      <Route path="/utang" element={<DebtsPage/>}/>
      <Route path="/laporan" element={<ReportsPage/>}/>
      <Route path="/pengaturan" element={<SettingsPage/>}/>
    </Route>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></Suspense>
}
