import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ErrorBox, PageHeader, Skeleton, ghostBtn, primaryBtn } from '../components/ui';

export default function Home({ onGo }) {
  const [stats, setStats] = useState(null);
  const [queue, setQueue] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(() => {
    api('/stats').then(setStats).catch((e) => setError(e.message));
    api('/review-queue').then(setQueue).catch(() => {});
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

  const live = (v, unit) => (v === null || v === undefined ? <Skeleton className="h-6 w-28" /> : `${v} ${unit}`);
  const steps = [
    { title: 'Add your class', text: 'Import your students from a CSV file.', live: live(stats?.totalStudents, 'students'), btn: 'Open class setup', go: 'class' },
    { title: 'Create an assignment', text: 'Add the questions and the answer key.', live: live(stats?.totalAssignments, 'assignments'), btn: 'Open assignments', go: 'assignments' },
    { title: 'Collect copies', text: 'Students upload, or you upload for them.', live: live(stats?.totalSubmissions, 'copies received'), btn: 'Open check', go: 'check' },
    { title: 'Review and release', text: 'Check only the flagged work, then release marks.', live: live(queue?.length, 'need you'), btn: 'Review now', go: 'check' },
  ];

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <PageHeader eyebrow="Welcome" title="Copy checking in four steps" subtitle="Work from left to right. Each card shows where you are.">
        <button onClick={() => onGo('how')} className={ghostBtn}>How it works</button>
      </PageHeader>
      <ErrorBox message={error} onRetry={load} />
      {notice && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400 mb-3">{notice}</p>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {steps.map((s, i) => (
          <div key={s.title} className="card-surface rounded-2xl p-5 flex flex-col animate-fade-up" style={{ animationDelay: `${i * 80}ms` }}>
            <span className="text-xs font-mono text-[var(--accent)]">STEP {i + 1}</span>
            <h2 className="font-display text-lg text-[var(--ink)] mt-1">{s.title}</h2>
            <p className="text-xs text-[var(--muted)] mt-1 flex-1">{s.text}</p>
            <p className="font-display text-xl text-[var(--ink)] mt-4 mb-3 min-h-7">{s.live}</p>
            <button onClick={() => onGo(s.go)} className={i === 3 ? primaryBtn : ghostBtn}>{s.btn}</button>
          </div>
        ))}
      </div>

      <div className="card-surface rounded-xl p-4 mt-8 flex items-center justify-between gap-3 flex-wrap">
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
