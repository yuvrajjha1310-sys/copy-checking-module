import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { Bar, ErrorBox, Skeleton, ghostBtn, primaryBtn } from '../components/ui';
import { useAuth } from '../context/AuthContext';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function ago(v) {
  const m = Math.round((Date.now() - new Date(v).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function Card({ title, action, children, className = '' }) {
  return (
    <section className={`card-surface rounded-2xl p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-display text-lg text-[var(--ink)]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint, onClick, tone }) {
  return (
    <button onClick={onClick} className="card-surface focus-ring rounded-2xl p-4 text-left hover:-translate-y-0.5 transition-transform">
      <p className="text-xs font-mono uppercase tracking-wider text-[var(--muted)]">{label}</p>
      <p className="font-display text-3xl mt-1 min-h-9" style={{ color: tone || 'var(--ink)' }}>
        {value === null ? <Skeleton className="h-7 w-14" /> : value}
      </p>
      <p className="text-xs text-[var(--muted)] mt-1">{hint}</p>
    </button>
  );
}

function Empty({ children }) {
  return <p className="text-sm text-[var(--muted)] py-6 text-center">{children}</p>;
}

export default function Home({ onGo }) {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [queue, setQueue] = useState(null);
  const [assignments, setAssignments] = useState(null);
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    setError('');
    api('/stats').then(setStats).catch((e) => setError(e.message));
    api('/review-queue').then(setQueue).catch(() => setQueue([]));
    api('/assignments').then(setAssignments).catch(() => setAssignments([]));
    api('/activity').then(setActivity).catch(() => setActivity([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function demo(kind) {
    if (kind === 'reset' && !window.confirm('Remove the demo class, assignment and copies?')) return;
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      await api(`/demo/${kind}`, { method: 'POST' });
      setNotice(kind === 'load' ? 'Demo data is ready. Open the Check page to see it.' : 'Demo data removed.');
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  const students = stats?.totalStudents ?? 0;
  const deadlines = useMemo(() => {
    if (!assignments) return null;
    const now = Date.now();
    const withDate = assignments.filter((a) => a.deadline);
    const upcoming = withDate.filter((a) => new Date(a.deadline).getTime() >= now).sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
    const recent = assignments.filter((a) => !upcoming.includes(a));
    return [...upcoming, ...recent].slice(0, 4);
  }, [assignments]);

  const perDay = stats?.perDay || [];
  const maxDay = Math.max(1, ...perDay.map((d) => d.count));
  const total14 = perDay.reduce((n, d) => n + d.count, 0);
  const steps = [
    { label: 'Add your class', done: students > 0, go: 'class' },
    { label: 'Create an assignment', done: (stats?.totalAssignments || 0) > 0, go: 'assignments' },
    { label: 'Collect copies', done: (stats?.totalSubmissions || 0) > 0, go: 'check' },
    { label: 'Review and release', done: stats && (queue?.length === 0) && (stats.totalSubmissions || 0) > 0, go: 'check' },
  ];
  const nothingYet = stats && stats.totalAssignments === 0 && stats.totalStudents === 0;

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <header className="mb-6 flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-xs tracking-widest uppercase text-[var(--accent)]/70 font-semibold mb-1">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="text-3xl font-display text-[var(--ink)]">{greeting()}, {user?.name?.split(' ')[0] || 'teacher'}</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            {queue === null ? 'Loading your day…' : queue.length === 0 ? 'Nothing needs your attention right now.' : `${queue.length} ${queue.length === 1 ? 'copy needs' : 'copies need'} your attention.`}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onGo('how')} className={ghostBtn}>How it works</button>
          <button onClick={() => onGo('assignments')} className={primaryBtn}>New assignment</button>
        </div>
      </header>

      <ErrorBox message={error} onRetry={load} />
      {notice && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400 mb-3">{notice}</p>}

      {/* Setup progress */}
      <nav aria-label="Setup steps" className="card-surface rounded-2xl px-4 py-3 mb-5 flex flex-wrap items-center gap-x-1 gap-y-2">
        {steps.map((st, i) => (
          <div key={st.label} className="flex items-center">
            <button onClick={() => onGo(st.go)} className="focus-ring rounded-full px-2.5 py-1 text-sm flex items-center gap-2 hover:bg-[var(--accent)]/10">
              <span
                aria-hidden="true"
                className={`h-5 w-5 rounded-full text-[11px] flex items-center justify-center border ${st.done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-[var(--border)] text-[var(--muted)]'}`}
              >
                {st.done ? '✓' : i + 1}
              </span>
              <span className={st.done ? 'text-[var(--ink)]' : 'text-[var(--muted)]'}>{st.label}</span>
              {st.done && <span className="sr-only">(done)</span>}
            </button>
            {i < steps.length - 1 && <span aria-hidden="true" className="text-[var(--border)] px-1">›</span>}
          </div>
        ))}
      </nav>

      {nothingYet ? (
        <Card title="Let's get started">
          <p className="text-sm text-[var(--muted)] mb-4">
            Your workspace is empty. Add your class and an assignment, or load a ready-made demo to see how everything works.
          </p>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => onGo('class')} className={primaryBtn}>Add your class</button>
            <button onClick={() => onGo('assignments')} className={ghostBtn}>Create an assignment</button>
            <button disabled={!!busy} onClick={() => demo('load')} className={ghostBtn}>{busy === 'load' && <span className="spinner" />}Load demo data</button>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <Kpi label="Copies received" value={stats ? stats.totalSubmissions : null} hint={stats ? `from ${students} students` : ' '} onClick={() => onGo('check')} />
            <Kpi label="Need you" value={queue ? queue.length : null} hint="flagged or unclear" tone={queue?.length ? '#f59e0b' : undefined} onClick={() => onGo('check')} />
            <Kpi label="Class average" value={stats ? (stats.averagePercent === null ? '—' : `${stats.averagePercent}%`) : null} hint="across marked work" onClick={() => onGo('results')} />
            <Kpi label="Possible copying" value={stats ? stats.possiblyCopied : null} hint="copies with a high match" tone={stats?.possiblyCopied ? 'var(--accent)' : undefined} onClick={() => onGo('check')} />
          </div>

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Card
              title="Needs you"
              className="lg:col-span-2"
              action={queue && queue.length > 4 ? <button onClick={() => onGo('check')} className="text-xs text-[var(--accent)] hover:underline focus-ring rounded">View all {queue.length}</button> : null}
            >
              {queue === null ? (
                <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
              ) : queue.length === 0 ? (
                <Empty>All clear. Everything else was marked automatically.</Empty>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {queue.slice(0, 4).map((it) => (
                    <li key={it.id} className="py-2.5 flex items-center justify-between gap-3 flex-wrap">
                      <div className="min-w-0">
                        <p className="text-sm text-[var(--ink)] truncate">{it.studentName} <span className="text-xs text-[var(--muted)] font-mono">· {it.studentRoll}</span></p>
                        <p className="text-xs text-[var(--muted)] truncate">{it.assignmentTitle}</p>
                        <p className="text-xs text-[var(--accent)] mt-0.5">{it.reasons[0]}</p>
                      </div>
                      <button onClick={() => onGo('check')} className={ghostBtn}>Review</button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Assignments" action={<button onClick={() => onGo('assignments')} className="text-xs text-[var(--accent)] hover:underline focus-ring rounded">Open</button>}>
              {deadlines === null ? (
                <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
              ) : deadlines.length === 0 ? (
                <Empty>No assignments yet.</Empty>
              ) : (
                <ul className="space-y-3">
                  {deadlines.map((a) => {
                    const n = a._count?.submissions || 0;
                    const past = a.deadline && new Date(a.deadline) < new Date();
                    return (
                      <li key={a.id}>
                        <p className="text-sm text-[var(--ink)] truncate">{a.title}</p>
                        <p className="text-xs text-[var(--muted)] mb-1">
                          {a.deadline ? `${past ? 'Closed' : 'Due'} ${fmtDate(a.deadline, false)}` : 'No deadline'} · {n}{students ? ` of ${students}` : ''} submitted
                        </p>
                        <Bar value={n} max={students || Math.max(n, 1)} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <Card title="Copies received, last 14 days" className="lg:col-span-2">
              {!stats ? (
                <Skeleton className="h-28 w-full" />
              ) : total14 === 0 ? (
                <Empty>No copies in the last 14 days.</Empty>
              ) : (
                <>
                  <div role="img" aria-label={`${total14} copies received in the last 14 days. Busiest day had ${maxDay}.`} className="flex items-end gap-1.5 h-28">
                    {perDay.map((d) => (
                      <div key={d.date} title={`${d.date}: ${d.count}`} className="flex-1 flex flex-col justify-end h-full">
                        <div className="rounded-t bg-[var(--accent)]/80" style={{ height: `${(d.count / maxDay) * 100}%`, minHeight: d.count ? 4 : 1, opacity: d.count ? 1 : 0.25 }} />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between text-[10px] text-[var(--muted)] mt-1.5">
                    <span>{perDay[0]?.date.slice(5)}</span>
                    <span>{total14} copies</span>
                    <span>{perDay[perDay.length - 1]?.date.slice(5)}</span>
                  </div>
                </>
              )}
            </Card>

            <Card title="Average by subject">
              {!stats ? (
                <Skeleton className="h-28 w-full" />
              ) : stats.bySubject.filter((s) => s.averagePercent !== null).length === 0 ? (
                <Empty>Marks will appear here.</Empty>
              ) : (
                <ul className="space-y-3">
                  {stats.bySubject.filter((s) => s.averagePercent !== null).slice(0, 4).map((s) => (
                    <li key={s.subject}>
                      <div className="flex justify-between text-xs text-[var(--muted)] mb-1">
                        <span className="truncate pr-2">{s.subject}</span>
                        <span className="font-mono">{s.averagePercent}%</span>
                      </div>
                      <Bar value={s.averagePercent} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card title="Recent activity" className="mb-4">
            {activity === null ? (
              <Skeleton className="h-16 w-full" />
            ) : activity.length === 0 ? (
              <Empty>Activity will show up here as students submit and marks change.</Empty>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {activity.map((a) => (
                  <li key={a.id} className="py-2 flex items-start justify-between gap-3 text-sm">
                    <p className="text-[var(--ink)] min-w-0">
                      <span className="font-medium">{a.student || 'A copy'}</span>
                      <span className="text-[var(--muted)]"> · {a.action}</span>
                      {a.assignment && <span className="block text-xs text-[var(--muted)] truncate">{a.assignment}</span>}
                    </p>
                    <time dateTime={a.createdAt} className="text-xs text-[var(--muted)] shrink-0">{ago(a.createdAt)}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <div className="card-surface rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-medium text-[var(--ink)]">Presenting this project?</p>
          <p className="text-xs text-[var(--muted)]">Load a sample class with an assignment and four copies (good, average, weak and copied). Remove it any time.</p>
        </div>
        <div className="flex gap-2">
          <button disabled={!!busy} onClick={() => demo('load')} className={primaryBtn}>{busy === 'load' && <span className="spinner" />}Load demo data</button>
          <button disabled={!!busy} onClick={() => demo('reset')} className={ghostBtn}>Remove demo data</button>
        </div>
      </div>
    </div>
  );
}
