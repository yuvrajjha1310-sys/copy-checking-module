import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api';
import { ErrorBox, ghostBtn } from './ui';

function Side({ side }) {
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium text-[var(--ink)]">{side.name} <span className="text-xs text-[var(--muted)]">· {side.roll}</span></p>
      <p className="text-xs text-[var(--muted)] mb-2">{side.percent}% of this copy matches the other</p>
      <div className="rounded-md border border-[var(--border)] p-3 max-h-[55vh] overflow-y-auto text-sm leading-relaxed whitespace-pre-wrap break-words">
        {side.segments.map((s, i) =>
          s.m ? <mark key={i} className="bg-[var(--accent)]/30 text-[var(--ink)] rounded-sm">{s.t}</mark> : <span key={i}>{s.t}</span>
        )}
      </div>
    </div>
  );
}

// Two submissions side by side, with the shared passages highlighted.
export default function CompareModal({ id, withId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/submissions/${id}/compare${withId ? `?with=${withId}` : ''}`).then(setData).catch((e) => setError(e.message));
  }, [id, withId]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="card-surface rounded-2xl p-5 w-full max-w-5xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg text-[var(--ink)]">Copy check, side by side</h2>
          <button onClick={onClose} className="btn focus-ring text-[var(--muted)] hover:text-[var(--ink)] rounded-md px-2" aria-label="Close">✕</button>
        </div>
        <ErrorBox message={error} />
        {!data && !error && <div className="py-10 flex justify-center"><span className="spinner text-[var(--accent)]" /></div>}
        {data && (
          <>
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
