import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';
import { ErrorBox, ghostBtn } from './ui';

function Side({ side }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-[var(--ink)]">{side.name} <span className="text-xs text-[var(--muted)]">· {side.roll}</span></p>
      <p className="text-xs text-[var(--muted)] mb-2">{side.percent}% of this copy matches the other</p>
      <div tabIndex={0} aria-label={`Text of ${side.name}`} className="focus-ring rounded-md border border-[var(--border)] p-3 max-h-[45vh] overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap break-words">
        {side.segments.map((s, i) =>
          s.m ? <mark key={i} className="bg-[var(--accent)]/30 text-[var(--ink)] rounded-sm">{s.t}</mark> : <span key={i}>{s.t}</span>
        )}
      </div>
    </div>
  );
}

const wordCount = (t) => t.trim().split(/\s+/).filter(Boolean).length;

function level(p) {
  if (p >= 70) return { name: 'High', cls: 'text-red-600 dark:text-red-400', text: 'A large part of the copy is shared. This is worth a close look.' };
  if (p >= 40) return { name: 'Medium', cls: 'text-amber-600 dark:text-amber-400', text: 'Some passages are shared. Check whether they are common wording or real copying.' };
  return { name: 'Low', cls: 'text-emerald-600 dark:text-emerald-400', text: 'Only small parts match. This is often common wording.' };
}

function Explain({ data }) {
  const stats = useMemo(() => {
    const runs = data.a.segments.filter((s) => s.m).map((s) => s.t.trim()).filter(Boolean);
    runs.sort((x, y) => wordCount(y) - wordCount(x));
    return { count: runs.length, longest: runs[0] ? wordCount(runs[0]) : 0, top: runs.slice(0, 3) };
  }, [data]);
  const lv = level(Math.max(data.a.percent, data.b.percent));
  return (
    <div className="rounded-lg border border-[var(--border)] p-4 mb-4 text-sm space-y-3">
      <p>
        <span className={`font-semibold ${lv.cls}`}>{lv.name} overlap ({Math.max(data.a.percent, data.b.percent)}%).</span>{' '}
        {lv.text} {stats.count} shared passage{stats.count === 1 ? '' : 's'}, the longest is {stats.longest} words.
      </p>
      {stats.top.length > 0 && (
        <div>
          <p className="text-xs font-medium text-[var(--muted)] mb-1">Longest shared passages</p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--ink)]">
            {stats.top.map((t, i) => <li key={i}>{t.length > 180 ? `${t.slice(0, 180)}…` : t}</li>)}
          </ul>
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3 text-xs text-[var(--muted)]">
        <div>
          <p className="font-medium text-[var(--ink)] mb-1">May not be copying</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Definitions and textbook phrases</li>
            <li>The question text written again in the answer</li>
            <li>Short matches of a few words</li>
          </ul>
        </div>
        <div>
          <p className="font-medium text-[var(--ink)] mb-1">Stronger signs of copying</p>
          <ul className="list-disc pl-4 space-y-0.5">
            <li>Long matches inside explanations</li>
            <li>The same points in the same order</li>
            <li>The same unusual mistakes or spellings</li>
          </ul>
        </div>
      </div>
      <p className="text-xs text-[var(--muted)]">
        The percentage is only a pointer, not proof. Marks were reduced automatically for flagged copies. If you decide it is not copying, enter the full marks and confirm.
      </p>
    </div>
  );
}

// Two submissions side by side, with the shared passages highlighted.
export default function CompareModal({ id, withId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    api(`/submissions/${id}/compare${withId ? `?with=${withId}` : ''}`).then(setData).catch((e) => setError(e.message));
  }, [id, withId]);

  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="cmp-title" className="card-surface rounded-2xl p-5 w-full max-w-5xl max-h-[90vh] overflow-y-auto outline-none">
        <div className="flex items-center justify-between mb-3">
          <h2 id="cmp-title" className="font-display text-lg text-[var(--ink)]">Copy check, side by side</h2>
          <button onClick={onClose} className="btn focus-ring text-[var(--muted)] hover:text-[var(--ink)] rounded-md px-2" aria-label="Close">✕</button>
        </div>
        <ErrorBox message={error} />
        {!data && !error && <div role="status" aria-label="Loading" className="py-10 flex justify-center"><span className="spinner text-[var(--accent)]" /></div>}
        {data && (
          <>
            <Explain data={data} />
            <p className="text-xs text-[var(--muted)] mb-3">Highlighted text is a run of 5 or more identical words found in both copies.</p>
            <div className="grid md:grid-cols-2 gap-4">
              <Side side={data.a} />
              <Side side={data.b} />
            </div>
          </>
        )}
        <div className="mt-4 flex justify-end"><button onClick={onClose} className={ghostBtn}>Close</button></div>
      </div>
    </div>,
    document.body
  );
}
