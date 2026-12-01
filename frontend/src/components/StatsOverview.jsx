import { useEffect, useState } from 'react'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5050/api'

const STAGES = [
  { label: 'Needs you', keys: ['PENDING', 'AUTO_CHECKED', 'IN_REVIEW'], color: '#f59e0b' },
  { label: 'Marked', keys: ['CHECKED'], color: 'var(--teal)' },
  { label: 'Shown to student', keys: ['RETURNED'], color: '#64748b' },
]

export default function StatsOverview() {
  const [counts, setCounts] = useState({})

  useEffect(() => {
    fetch(`${API_BASE}/submissions`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (!Array.isArray(data)) return
        const tally = {}
        for (const s of data) tally[s.status] = (tally[s.status] || 0) + 1
        setCounts(tally)
      })
      .catch(() => {})
  }, [])

  return (
    <div className="grid grid-cols-3 gap-4 mb-6">
      {STAGES.map((s, i) => (
        <div key={s.label} className="card-surface rounded-2xl p-5 animate-fade-up hover:-translate-y-0.5" style={{ animationDelay: `${i * 80}ms` }}>
          <div className="text-xs font-mono uppercase tracking-wider" style={{ color: 'var(--muted)' }}>{s.label}</div>
          <div className="font-display text-4xl mt-1" style={{ color: s.color }}>
            {s.keys.reduce((n, k) => n + (counts[k] || 0), 0)}
          </div>
        </div>
      ))}
    </div>
  )
}
