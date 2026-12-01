import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { Bar, ErrorBox, Label, Modal, Spinner, StatusChip, inputCls, primaryBtn, ghostBtn } from './ui';

// Staff view of one submission: auto-check result, plagiarism flag, accept/override marks, activity timeline.
export default function SubmissionDetail({ id, onClose, onChanged }) {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [marks, setMarks] = useState('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api(`/submissions/${id}/detail`);
      setS(d);
      setMarks(d.autoResult?.suggestedMarks ?? d.marksObtained ?? '');
      setRemarks(d.autoResult?.feedback ?? d.remarks ?? '');
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function run(kind, fn) {
    setBusy(kind);
    setError('');
    try {
      await fn();
      await load();
      onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  const ar = s?.autoResult;
  const threshold = s?.assignment?.plagiarismThreshold ?? 70;
  const flagged = ar && ar.plagiarism >= threshold;
  const finalised = s && ['CHECKED', 'RETURNED'].includes(s.status);

  return (
    <Modal title={s ? `${s.studentName} · ${s.assignmentTitle}` : 'Submission'} wide onClose={onClose}>
      {!s && !error && <Spinner />}
      {!s && error && <ErrorBox message={error} />}
      {s && (
        <div className="space-y-5">
          <div className="flex items-center gap-3 text-sm text-[var(--muted)] flex-wrap">
            <StatusChip status={s.status} />
            <span>Roll {s.studentRoll}</span>
            <span>· {s.subject}</span>
            <span>· submitted {fmtDate(s.submittedAt)}</span>
          </div>

          {!ar ? (
            <div className="rounded-md border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
              No auto-check result yet.
              {!s.hasText && ' No readable text was found in this file, so it needs manual marking.'}
              <div className="mt-3">
                <button
                  disabled={!!busy || !s.assignmentId}
                  onClick={() => run('rerun', () => api(`/submissions/${id}/auto-check`, { method: 'POST' }))}
                  className={ghostBtn}
                >
                  {busy === 'rerun' ? 'Checking…' : 'Run auto-check'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {flagged && (
                <div className="rounded-md border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-[var(--accent)] text-sm px-3 py-2">
                  Possible copying: {Math.round(ar.plagiarism)}% match
                  {ar.plagiarizedWith ? ` with submission #${ar.plagiarizedWith}` : ''} (flag level {threshold}%). Please review before accepting.
                </div>
              )}
              {ar.needsReview && !flagged && (
                <div className="rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-sm px-3 py-2">
                  Needs teacher review: the checker was not sure about some answers (marked below).
                </div>
              )}
              {ar.lateDeduction > 0 && (
                <p className="text-xs text-[var(--muted)]">Late submission: {ar.lateDeduction} marks deducted.</p>
              )}
              <div className="grid sm:grid-cols-4 gap-3">
                <Metric label="Suggested marks" value={`${ar.suggestedMarks}/${s.maxMarks}`} />
                <Metric label="Keywords" value={`${Math.round(ar.keywordScore)}%`} bar={ar.keywordScore} />
                <Metric label="Similarity to model" value={`${Math.round(ar.similarity)}%`} bar={ar.similarity} />
                <Metric label="Match with peers" value={`${Math.round(ar.plagiarism)}%`} bar={ar.plagiarism} color={flagged ? 'var(--accent)' : 'var(--teal)'} />
              </div>
              {ar.questionResults?.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-display text-base">
                    Question-wise marks {ar.aiUsed ? <span className="text-xs text-[var(--muted)]">· marked by AI</span> : <span className="text-xs text-[var(--muted)]">· rule-based</span>}
                  </h3>
                  {ar.questionResults.map((q) => {
                    const unsure = q.confidence < 0.6;
                    const matched = Array.isArray(q.matchedPoints) ? q.matchedPoints : [];
                    const missed = Array.isArray(q.missedPoints) ? q.missedPoints : [];
                    return (
                      <div key={q.id} className="rounded-md border border-[var(--border)] p-3 text-sm space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-medium">
                            Q{q.question?.number}. <span className="font-normal text-[var(--muted)]">{q.question?.text}</span>
                          </p>
                          <span className="font-mono shrink-0">
                            {q.marksAwarded}/{q.maxMarks}
                          </span>
                        </div>
                        <Bar value={q.marksAwarded} max={q.maxMarks} />
                        {unsure && <p className="text-xs text-amber-700 dark:text-amber-300">Needs teacher review (confidence {Math.round(q.confidence * 100)}%)</p>}
                        <div className="grid sm:grid-cols-2 gap-3">
                          <Chips title="Points found" items={matched} tone="ok" />
                          <Chips title="Points missed" items={missed} tone="miss" />
                        </div>
                        {q.feedback && <p className="text-xs text-[var(--muted)]">{q.feedback}</p>}
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <Chips title="Matched keywords" items={ar.matchedKeywords} tone="ok" />
                <Chips title="Missing keywords" items={ar.missingKeywords} tone="miss" />
              </div>
              <p className="text-xs text-[var(--muted)]">{ar.wordCount} words</p>
            </>
          )}

          {s.textPreview && (
            <details className="text-sm">
              <summary className="cursor-pointer text-[var(--muted)]">Extracted text preview</summary>
              <p className="mt-2 whitespace-pre-wrap text-[var(--ink)]/80 max-h-48 overflow-auto border border-[var(--border)] rounded-md p-3">
                {s.textPreview}
              </p>
            </details>
          )}

          {s.copyFilePath && (
            <a
              href={`${import.meta.env.VITE_API_URL || 'http://localhost:5050/api'}/submissions/${id}/copy`}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-[var(--accent)] hover:underline"
            >
              Open submitted file ({s.copyFileName})
            </a>
          )}

          {!finalised ? (
            ar ? (
              <div className="rounded-md border border-[var(--border)] p-4 space-y-3">
                <h3 className="font-display text-base">Accept or adjust</h3>
                <div className="grid sm:grid-cols-[8rem_1fr] gap-3">
                  <div>
                    <Label>Marks (of {s.maxMarks})</Label>
                    <input type="number" className={inputCls} value={marks} onChange={(e) => setMarks(e.target.value)} />
                  </div>
                  <div>
                    <Label>Remarks</Label>
                    <textarea rows={3} className={inputCls} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                  </div>
                </div>
                <div className="flex justify-between gap-2 flex-wrap">
                  <button
                    disabled={!!busy}
                    onClick={() => run('rerun', () => api(`/submissions/${id}/auto-check`, { method: 'POST' }))}
                    className={ghostBtn}
                  >
                    {busy === 'rerun' ? 'Checking…' : 'Re-run auto-check'}
                  </button>
                  <button
                    disabled={!!busy || marks === ''}
                    onClick={() =>
                      run('accept', () =>
                        api(`/submissions/${id}/accept-auto`, { method: 'PATCH', body: { marks: Number(marks), remarks } })
                      )
                    }
                    className={primaryBtn}
                  >
                    {busy === 'accept' && <span className="spinner" />}
                    Save marks
                  </button>
                </div>
              </div>
            ) : null
          ) : (
            <p className="text-sm text-[var(--muted)]">
              Marked {s.marksObtained}/{s.maxMarks}
              {s.checkerName ? ` by ${s.checkerName}` : ''}. Return it to the student from the board.
            </p>
          )}

          <ErrorBox message={error} />

          <div>
            <h3 className="font-display text-base mb-2">Activity</h3>
            {s.activity.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Nothing recorded yet.</p>
            ) : (
              <ol className="relative border-l border-[var(--border)] ml-2 space-y-3">
                {s.activity.map((a) => (
                  <li key={a.id} className="pl-4 relative">
                    <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                    <p className="text-sm">{a.action}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {a.byName} · {fmtDate(a.createdAt)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Metric({ label, value, bar, color }) {
  return (
    <div className="rounded-md border border-[var(--border)] p-3">
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="font-display text-2xl mt-0.5">{value}</p>
      {bar !== undefined && (
        <div className="mt-2">
          <Bar value={bar} color={color} />
        </div>
      )}
    </div>
  );
}

function Chips({ title, items, tone }) {
  const list = Array.isArray(items) ? items : [];
  const cls =
    tone === 'ok'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';
  return (
    <div>
      <p className="text-xs text-[var(--muted)] mb-1">{title}</p>
      {list.length === 0 ? (
        <p className="text-xs text-[var(--muted)]">None</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {list.map((k, i) => (
            <span key={i} className={`border rounded-full px-2 py-0.5 text-xs ${cls}`}>
              {typeof k === 'string' ? k : k.word}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
