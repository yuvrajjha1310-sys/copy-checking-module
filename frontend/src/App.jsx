import { useState } from 'react'
import Home from './pages/Home'
import Assignments from './pages/Assignments'
import Check from './pages/Check'
import Results from './pages/Results'
import ClassSetup from './pages/ClassSetup'
import HowItWorks from './pages/HowItWorks'
import StudentPortal from './pages/StudentPortal'
import Login from './pages/Login'
import ThemeToggle from './components/ThemeToggle'
import FaceLoginSettings from './components/FaceLoginSettings'
import { AuthProvider, useAuth } from './context/AuthContext'

const STAFF_TABS = [
  { key: 'home', label: 'Home' },
  { key: 'assignments', label: 'Assignments' },
  { key: 'check', label: 'Check' },
  { key: 'results', label: 'Results' },
]
const MORE = [
  { key: 'class', label: 'Class setup' },
  { key: 'how', label: 'How it works' },
]

function StaffApp() {
  const [tab, setTab] = useState('home')
  const [open, setOpen] = useState(false)
  const pill = (on) =>
    `btn focus-ring rounded-full px-4 py-1.5 text-sm font-medium border ${
      on
        ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10'
        : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
    }`
  const go = (k) => {
    setOpen(false)
    setTab(k)
  }
  return (
    <div className="relative z-10">
      <nav className="max-w-6xl mx-auto px-6 pt-8 flex gap-1 items-center">
        {STAFF_TABS.map((t) => (
          <button key={t.key} onClick={() => go(t.key)} className={pill(tab === t.key)}>
            {t.label}
          </button>
        ))}
        <div className="relative">
          <button onClick={() => setOpen((o) => !o)} className={pill(MORE.some((m) => m.key === tab))}>
            Settings ▾
          </button>
          {open && (
            <div className="absolute left-0 mt-1 w-40 card-surface rounded-lg py-1 z-30">
              {MORE.map((m) => (
                <button key={m.key} onClick={() => go(m.key)} className="block w-full text-left px-3 py-2 text-sm text-[var(--ink)] hover:bg-[var(--accent)]/10">
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>
      {tab === 'home' && <Home key="home" onGo={go} />}
      {tab === 'assignments' && <Assignments key="assignments" />}
      {tab === 'check' && <Check key="check" />}
      {tab === 'results' && <Results key="results" />}
      {tab === 'class' && <ClassSetup key="class" />}
      {tab === 'how' && <HowItWorks key="how" />}
    </div>
  )
}

function AppShell() {
  const { user, loading, logout } = useAuth()
  const roleLabel = user ? user.role.charAt(0) + user.role.slice(1).toLowerCase() : ''

  return (
    <div className="relative min-h-screen">
      <div className="aurora">
        <span className="a1" />
        <span className="a2" />
      </div>

      <div className="fixed top-6 right-6 z-20 flex items-center gap-3">
        {user && (
          <div className="animate-fade-up flex items-center gap-2 card-surface rounded-full pl-3 pr-1 py-1">
            <span className="text-xs font-medium text-[var(--ink)]">{user.name}</span>
            <span className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{roleLabel}</span>
            {user.role !== 'ADMIN' && <FaceLoginSettings />}
            <button
              onClick={logout}
              className="btn focus-ring text-xs text-[var(--muted)] hover:text-[var(--ink)] rounded-full px-2 py-1"
            >
              Sign out
            </button>
          </div>
        )}
        <ThemeToggle />
      </div>

      {loading ? (
        <div className="min-h-screen flex items-center justify-center">
          <span className="spinner text-[var(--accent)] text-2xl" />
        </div>
      ) : user ? (
        user.role === 'STUDENT' ? <StudentPortal key="student" /> : <StaffApp key="staff" />
      ) : (
        <div key="login" className="animate-page-in">
          <Login />
        </div>
      )}
    </div>
  )
}

function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  )
}

export default App
