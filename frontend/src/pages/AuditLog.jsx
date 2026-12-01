import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import { Empty, ErrorBox, Label, PageHeader, Spinner, ghostBtn, inputCls } from '../components/ui';

const RANGES = [
  ['0', 'All time'],
  ['1', 'Last 24 hours'],
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
];

export default function AuditLog() {
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [days, setDays] = useState('0');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    const params = new URLSearchParams({ days, limit: '300' });
    if (q.trim()) params.set('q', q.trim());
    if (action) params.set('action', action);
    api(`/audit?${params}`)
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, [q, action, days]);

  // Wait a moment after typing so we do not ask the server on every key.
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  function csv() {
    downloadCsv(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['When', 'Who', 'What they did', 'Student', 'Roll no.', 'Assignment'],
      ...data.rows.map((r) => [fmtDate(r.createdAt), r.byName, r.action, r.student, r.roll, r.assignment]),
    ]);
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <PageHeader eyebrow="Settings" title="Audit log" subtitle="Who did what to which copy, and when. Marks, releases, edits and returns are all recorded here.">
        {data && data.rows.length > 0 && <button onClick={csv} className={ghostBtn}>Download CSV</button>}
      </PageHeader>
      <ErrorBox message={error} onRetry={load} />

      <div className="grid sm:grid-cols-3 gap-3 mb-5">
        <div className="sm:col-span-1">
          <Label>Search</Label>
          <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Teacher, student, roll no. or assignment" />
        </div>
        <div>
          <Label>What happened</Label>
          <select className={inputCls} value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Everything</option>
            {(data?.actions || []).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <div>
          <Label>When</Label>
          <select className={inputCls} value={days} onChange={(e) => setDays(e.target.value)}>
            {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>

      {data === null ? <Spinner /> : data.rows.length === 0 ? (
        <Empty>No matching activity.</Empty>
      ) : (
        <>
          <p className="text-xs text-[var(--muted)] mb-2" aria-live="polite">
            Showing {data.rows.length}{data.total > data.rows.length ? ` of ${data.total}` : ''} entries, newest first.
          </p>
          <div className="rounded-lg overflow-x-auto card-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                  <th scope="col" className="px-4 py-3">When</th>
                  <th scope="col" className="px-4 py-3">Who</th>
                  <th scope="col" className="px-4 py-3">What they did</th>
                  <th scope="col" className="px-4 py-3">Student</th>
                  <th scope="col" className="px-4 py-3">Assignment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2 text-[var(--muted)] whitespace-nowrap">{fmtDate(r.createdAt)}</td>
                    <td className="px-4 py-2 text-[var(--ink)]">{r.byName}</td>
                    <td className="px-4 py-2 text-[var(--ink)]">{r.action}</td>
                    <td className="px-4 py-2">
                      {r.student || '—'}
                      {r.roll && <span className="block text-xs font-mono text-[var(--muted)]">{r.roll}</span>}
                    </td>
                    <td className="px-4 py-2 text-[var(--muted)]">{r.assignment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}