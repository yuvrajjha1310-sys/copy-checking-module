import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Bar, Empty, ErrorBox, PageHeader, Spinner } from '../components/ui';

const STATUS_COLORS = {
  PENDING: '#f59e0b',
  AUTO_CHECKED: '#8b5cf6',
  IN_REVIEW: '#0ea5e9',
  CHECKED: '#10b981',
  RETURNED: '#64748b',
};
const STATUS_LABELS = {
  PENDING: 'Needs you',
  AUTO_CHECKED: 'Needs you (auto)',
  IN_REVIEW: 'Needs you (review)',
  CHECKED: 'Marked',
  RETURNED: 'Shown to student',
};

export default function Analytics() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/stats').then(setD).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 animate-page-in relative z-10">
      <PageHeader eyebrow="Module — Evaluation" title="Analytics" subtitle="How work is moving and how students are doing." />
      <ErrorBox message={error} />
      {!d && !error && <Spinner />}
      {d && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Kpi label="Submissions" value={d.totalSubmissions} />
            <Kpi label="Assignments" value={d.totalAssignments} />
            <Kpi label="Average score" value={d.averagePercent != null ? `${d.averagePercent}%` : '—'} />
            <Kpi label="Possibly copied" value={d.possiblyCopied} warn={d.possiblyCopied > 0} />
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <Card title="Submissions by status">
              {d.totalSubmissions === 0 ? (
                <Empty>No data yet.</Empty>
              ) : (
                <div className="space-y-3">
                  {Object.keys(STATUS_LABELS).map((k) => (
                    <div key={k}>
                      <div className="flex justify-between text-xs mb-1">
                        <span>{STATUS_LABELS[k]}</span>
                        <span className="font-mono">{d.byStatus[k] || 0}</span>
                      </div>
                      <Bar value={d.byStatus[k] || 0} max={d.totalSubmissions} color={STATUS_COLORS[k]} />
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Average score by subject">
              {d.bySubject.filter((s) => s.averagePercent != null).length === 0 ? (
                <Empty>Scores appear once work is checked.</Empty>
              ) : (
                <div className="space-y-3">
                  {d.bySubject
                    .filter((s) => s.averagePercent != null)
                    .map((s) => (
                      <div key={s.subject}>
                        <div className="flex justify-between text-xs mb-1">
                          <span>{s.subject}</span>
                          <span className="font-mono">{s.averagePercent}%</span>
                        </div>
                        <Bar value={s.averagePercent} color="var(--teal)" />
                      </div>
                    ))}
                </div>
              )}
            </Card>
          </div>

          <Card title="Submissions, last 14 days">
            <DayChart data={d.perDay} />
          </Card>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, warn }) {
  return (
    <div className="card-surface rounded-2xl p-5 animate-fade-up">
      <div className="text-xs font-mono uppercase tracking-wider text-[var(--muted)]">{label}</div>
      <div className="font-display text-4xl mt-1" style={{ color: warn ? 'var(--accent)' : 'var(--ink)' }}>
        {value}
      </div>
    </div>
  );
}

function Card({ title, children }) {
  return (
    <div className="card-surface rounded-2xl p-5">
      <h3 className="font-display text-lg mb-4">{title}</h3>
      {children}
    </div>
  );
}

function DayChart({ data }) {
  const max = Math.max(1, ...data.map((p) => p.count));
  return (
    <div className="flex items-end gap-1.5 h-40">
      {data.map((p) => (
        <div key={p.date} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${p.date}: ${p.count}`}>
          <span className="text-[10px] font-mono text-[var(--muted)] mb-1">{p.count || ''}</span>
          <div
            className="w-full rounded-t bg-[var(--accent)] transition-all duration-500"
            style={{ height: `${(p.count / max) * 100}%`, minHeight: p.count ? 4 : 2, opacity: p.count ? 1 : 0.2 }}
          />
          <span className="text-[10px] text-[var(--muted)] mt-1">{p.date.slice(8)}</span>
        </div>
      ))}
    </div>
  );
}
