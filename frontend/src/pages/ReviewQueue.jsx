import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { Empty, ErrorBox, PageHeader, Spinner, ghostBtn, inputCls, primaryBtn } from '../components/ui';
import CompareModal from '../components/CompareModal';
import SubmissionDetail from '../components/SubmissionDetail';

function Item({ it, onDone, onCompare, onOpen }) {
  const [marks, setMarks] = useState(it.recheck ? it.marksObtained ?? '' : it.suggestedMarks ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(path, body) {
    setBusy(true);
    setError('');
    try {
      await api(`/submissions/${it.id}/${path}`, { method: 'POST', body });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="card-surface rounded-xl p-4 animate-fade-up">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="font-medium text-[var(--ink)]">{it.studentName} <span className="text-xs text-[var(--muted)] font-mono">· {it.studentRoll}</span></p>
          <p className="text-xs text-[var(--muted)]">{it.assignmentTitle} · {it.subject} · {fmtDate(it.submittedAt)}</p>
        </div>
        {it.suggestedMarks !== null && !it.recheck && (
          <p className="text-xs text-[var(--muted)]">{it.aiUsed ? 'AI' : 'Rule-based'} suggests <span className="font-mono text-[var(--ink)]">{it.suggestedMarks}/{it.maxMarks}</span></p>
        )}
        {it.recheck && <p className="text-xs text-[var(--muted)]">Current marks <span className="font-mono text-[var(--ink)]">{it.marksObtained}/{it.maxMarks}</span></p>}
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {it.reasons.map((r) => (
          <span key={r} className="text-xs rounded-full border border-[var(--accent)]/40 text-[var(--accent)] bg-[var(--accent)]/10 px-2 py-0.5">{r}</span>
        ))}
      </div>

      {it.plagiarizedWith && (
        <p className="text-xs text-[var(--muted)] mt-3">
          Marks were reduced automatically because of the match. Use <strong>Compare copies</strong> to look at the shared passages. If you decide it is not copying, enter the full marks and confirm.
        </p>
      )}
      {it.recheckNote && <p className="text-sm mt-3 rounded-md bg-[var(--accent)]/10 px-3 py-2"><strong>Student says:</strong> {it.recheckNote}</p>}
      {it.feedback && (
        <details className="mt-3 text-xs text-[var(--muted)]">
          <summary className="cursor-pointer">Question-wise feedback</summary>
          <p className="whitespace-pre-line mt-1">{it.feedback}</p>
        </details>
      )}

      <div className="mt-3 flex items-center gap-2 flex-wrap">
        <input type="number" min="0" max={it.maxMarks} value={marks} onChange={(e) => setMarks(e.target.value)} className={`${inputCls} !w-24`} aria-label="Marks" />
        <span className="text-xs text-[var(--muted)]">/ {it.maxMarks}</span>
        {it.recheck ? (
          <>
            <button disabled={busy} onClick={() => run('recheck-resolve', { action: 'keep' })} className={ghostBtn}>Keep marks</button>
            <button disabled={busy || marks === ''} onClick={() => run('recheck-resolve', { action: 'set', marks: Number(marks) })} className={primaryBtn}>Save new marks</button>
            <button disabled={busy} onClick={() => run('recheck-resolve', { action: 'rerun' })} className={ghostBtn}>Check again with AI</button>
          </>
        ) : (
          <button disabled={busy || marks === ''} onClick={() => run('approve', { marks: Number(marks) })} className={primaryBtn}>Confirm marks</button>
        )}
        {it.plagiarizedWith && <button onClick={() => onCompare(it)} className={ghostBtn}>Compare copies</button>}
        <button onClick={() => onOpen(it.id)} className={ghostBtn}>View copy and text</button>
      </div>
      <div className="mt-2"><ErrorBox message={error} /></div>
    </div>
  );
}

export default function ReviewQueue({ embedded = false, onChanged }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [compare, setCompare] = useState(null);
  const [detailId, setDetailId] = useState(null);

  const load = useCallback(() => {
    api('/review-queue').then(setItems).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className={embedded ? '' : 'max-w-4xl mx-auto px-6 py-6 animate-page-in'}>
      {!embedded && <PageHeader eyebrow="Teacher" title="Review queue" subtitle="Only the work that needs you: possible copying, unclear answers, unreadable files and re-check requests." />}
      <ErrorBox message={error} onRetry={load} />
      {items === null && !error ? <Spinner /> : items && items.length === 0 ? (
        <Empty>Nothing needs you right now. Everything else was marked automatically.</Empty>
      ) : (
        <div className="space-y-3">
          {items?.map((it) => <Item key={it.id} it={it} onDone={() => { load(); if (onChanged) onChanged(); }} onCompare={setCompare} onOpen={setDetailId} />)}
        </div>
      )}
      {detailId && <SubmissionDetail id={detailId} onClose={() => setDetailId(null)} onChanged={() => { load(); if (onChanged) onChanged(); }} />}
      {compare && <CompareModal id={compare.id} withId={compare.plagiarizedWith} onClose={() => setCompare(null)} />}
    </div>
  );
}
