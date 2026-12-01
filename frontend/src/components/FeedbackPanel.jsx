import { useState } from 'react';
import { api } from '../lib/api';
import { ErrorBox, ghostBtn, inputCls, primaryBtn } from './ui';

// Student view of one returned submission: marks per question, and a re-check request.
export default function FeedbackPanel({ s, onChanged }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function sendRecheck() {
    setBusy(true);
    setError('');
    try {
      await api(`/my-submissions/${s.id}/recheck`, { method: 'POST', body: { note } });
      setAsking(false);
      setNote('');
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-sm">
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => setOpen((o) => !o)} className="text-xs text-[var(--accent)] hover:underline">
          {open ? 'Hide feedback' : 'View feedback'}
        </button>
        {s.recheckStatus === 'REQUESTED' && <span className="text-xs text-[var(--muted)]">Re-check requested. Your teacher will look at it.</span>}
        {s.recheckStatus === 'RESOLVED' && <span className="text-xs text-emerald-600 dark:text-emerald-400">Your re-check has been reviewed.</span>}
        {!s.recheckStatus && (
          <button onClick={() => setAsking((a) => !a)} className="text-xs text-[var(--muted)] hover:text-[var(--ink)]">Ask for a re-check</button>
        )}
      </div>

      {asking && (
        <div className="mt-2 space-y-2 max-w-md">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Which question or marks do you want checked again, and why?"
            className={inputCls}
          />
          <ErrorBox message={error} />
          <div className="flex gap-2">
            <button onClick={sendRecheck} disabled={busy || note.trim().length < 3} className={primaryBtn}>{busy ? 'Sending…' : 'Send request'}</button>
            <button onClick={() => setAsking(false)} className={ghostBtn}>Cancel</button>
          </div>
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-3">
          {s.feedback.length === 0 && <p className="text-xs text-[var(--muted)]">There is no question-wise breakdown for this work.</p>}
          {s.feedback.map((q) => (
            <div key={q.number} className="rounded-md border border-[var(--border)] p-3">
              <div className="flex justify-between gap-3">
                <p className="font-medium">Q{q.number}. {q.text}</p>
                <p className="font-mono shrink-0">{q.marksAwarded}/{q.maxMarks}</p>
              </div>
              {q.matchedPoints?.length > 0 && <p className="text-xs mt-2 text-emerald-600 dark:text-emerald-400">You covered: {q.matchedPoints.join('; ')}</p>}
              {q.missedPoints?.length > 0 && <p className="text-xs mt-1 text-[var(--accent)]">You missed: {q.missedPoints.join('; ')}</p>}
              {q.feedback && <p className="text-xs mt-1 text-[var(--muted)]">{q.feedback}</p>}
              {q.correctAnswer && <p className="text-xs mt-2 text-[var(--muted)] whitespace-pre-line"><strong>Model answer:</strong> {q.correctAnswer}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
