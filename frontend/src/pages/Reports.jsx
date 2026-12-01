import { useEffect, useState } from 'react';
import { api, download, fmtDate } from '../lib/api';
import { downloadCsv } from '../lib/csv';
import { Empty, ErrorBox, Label, PageHeader, Spinner, StatusChip, ghostBtn, inputCls, primaryBtn } from '../components/ui';

export default function Reports() {
  const [assignments, setAssignments] = useState(null);
  const [id, setId] = useState('');
  const [rep, setRep] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api('/assignments').then((a) => {
      setAssignments(a);
      if (a[0]) setId(String(a[0].id));
    }).catch((e) => setError(e.message));
  }, []);

  function loadReport(aid = id) {
    if (!aid) return;
    setRep(null);
    api(`/reports/assignment/${aid}`).then(setRep).catch((e) => setError(e.message));
  }
  useEffect(() => {
    loadReport(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function release() {
    if (!window.confirm(`Show the marks to ${rep.summary.held} student(s) now?`)) return;
    try {
      const r = await api(`/assignments/${id}/release`, { method: 'POST' });
      setNotice(`Released marks to ${r.released} student(s).`);
      loadReport();
    } catch (err) {
      setError(err.message);
    }
  }

  function csv() {
    const qn = rep.questions.map((q) => `Q${q.number}`);
    downloadCsv(`${rep.assignment.title}-results.csv`, [
      ['Roll no.', 'Name', 'Status', 'Marks', 'Out of', ...qn, 'Submitted'],
      ...rep.rows.map((r) => [r.roll, r.name, r.status, r.marks ?? '', r.maxMarks, ...rep.questions.map((q) => r.questionMarks[q.number] ?? ''), fmtDate(r.submittedAt)]),
    ]);
  }

  async function excel() {
    setError('');
    try {
      await download(`/reports/assignment/${id}/excel`, `${rep.assignment.title}-results.xlsx`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <style>{`@media print { .fixed, nav, .no-print { display: none !important; } :root { --ink:#000; --muted:#444; --border:#bbb; } body, .card-surface { background:#fff !important; } .aurora { display:none !important; } }`}</style>
      <PageHeader eyebrow="Step 4" title="Results" subtitle="Marks for the whole class, how each question went, and release marks to students.">
        {rep && (
          <span className="no-print flex gap-2">
            <button onClick={excel} className={ghostBtn}>Download Excel</button>
            <button onClick={csv} className={ghostBtn}>Download CSV</button>
            <button onClick={() => window.print()} className={ghostBtn}>Print / Save as PDF</button>
          </span>
        )}
      </PageHeader>
      <ErrorBox message={error} />
      {notice && <p className="text-sm text-emerald-600 dark:text-emerald-400 mb-3">{notice}</p>}

      {assignments === null ? <Spinner /> : assignments.length === 0 ? <Empty>Create an assignment first.</Empty> : (
        <>
          <div className="mb-5 max-w-sm no-print">
            <Label>Assignment</Label>
            <select className={inputCls} value={id} onChange={(e) => { setNotice(''); setId(e.target.value); }}>
              {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}{a.subject ? ` · ${a.subject.name}` : ''}</option>)}
            </select>
          </div>

          {!rep ? <Spinner /> : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
                {[
                  ['Submitted', rep.summary.submitted],
                  ['Marked', rep.summary.marked],
                  ['Average', rep.summary.average ?? '—'],
                  ['Highest', rep.summary.highest ?? '—'],
                  ['Lowest', rep.summary.lowest ?? '—'],
                ].map(([k, v]) => (
                  <div key={k} className="card-surface rounded-xl p-3">
                    <p className="text-xs text-[var(--muted)]">{k}</p>
                    <p className="font-display text-2xl text-[var(--ink)]">{v}</p>
                  </div>
                ))}
              </div>

              {rep.summary.held > 0 && (
                <div className="card-surface rounded-xl p-4 mb-6 flex items-center justify-between gap-3 flex-wrap no-print">
                  <p className="text-sm text-[var(--ink)]">{rep.summary.held} student(s) have marks waiting. Students cannot see them yet.</p>
                  <button onClick={release} className={primaryBtn}>Release marks to everyone</button>
                </div>
              )}
              {rep.assignment.holdMarks && rep.summary.held === 0 && (
                <p className="text-xs text-[var(--muted)] mb-4 no-print">This assignment holds marks until you release them. New work will wait here.</p>
              )}

              {rep.questions.length > 0 && (
                <div className="card-surface rounded-xl p-4 mb-6">
                  <p className="text-sm font-medium text-[var(--ink)] mb-3">How each question went (average marks)</p>
                  <div className="space-y-2">
                    {rep.questions.map((q) => (
                      <div key={q.number}>
                        <div className="flex justify-between text-xs text-[var(--muted)] mb-1">
                          <span className="truncate pr-3">Q{q.number}. {q.text}</span>
                          <span className="font-mono shrink-0">{q.average === null ? '—' : `${q.average}/${q.maxMarks} (${q.percent}%)`}</span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden"><div className="h-full bg-[var(--accent)]" style={{ width: `${q.percent || 0}%` }} /></div>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-3">A low bar means many students lost marks there. That topic may need teaching again.</p>
                </div>
              )}

              {rep.rows.length === 0 ? <Empty>No submissions for this assignment yet.</Empty> : (
                <div className="rounded-lg overflow-x-auto card-surface mb-6">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                        <th scope="col" className="px-4 py-3">Roll no.</th><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Status</th><th scope="col" className="px-4 py-3">Marks</th>
                        {rep.questions.map((q) => <th key={q.number} className="px-2 py-3">Q{q.number}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {rep.rows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-2 font-mono">{r.roll}</td>
                          <td className="px-4 py-2">{r.name}</td>
                          <td className="px-4 py-2"><StatusChip status={r.status} /></td>
                          <td className="px-4 py-2 font-mono">{r.marks === null ? '—' : `${r.marks}/${r.maxMarks}`}</td>
                          {rep.questions.map((q) => <td key={q.number} className="px-2 py-2 font-mono text-[var(--muted)]">{r.questionMarks[q.number] ?? '—'}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {rep.notSubmitted.length > 0 && (
                <p className="text-xs text-[var(--muted)]">
                  Not submitted yet ({rep.notSubmitted.length}): {rep.notSubmitted.map((s) => `${s.name} (${s.rollNo})`).join(', ')}
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}