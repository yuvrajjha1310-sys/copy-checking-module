import { useEffect, useRef, useState } from 'react';
import { PageHeader, inputCls } from '../components/ui';
import ReviewQueue from './ReviewQueue';
import CopyChecking from './CopyChecking';
import StatsOverview from '../components/StatsOverview';
import BulkUpload from '../components/BulkUpload';

const STATUS_FILTERS = [
  ['', 'Any status'],
  ['needs you', 'Needs you'],
  ['marked', 'Marked'],
  ['shown to student', 'Shown to student'],
];

export default function Check() {
  const [ver, setVer] = useState(0); // bump to refresh the lists
  const refresh = () => setVer((v) => v + 1);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [counts, setCounts] = useState({ shown: 0, total: 0 });
  const listRef = useRef(null);

  // Hides the rows of the All submissions table that do not match the search.
  // It re-runs whenever the table reloads, so the filter stays on after a refresh.
  useEffect(() => {
    const root = listRef.current;
    if (!root) return undefined;
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const apply = () => {
      let shown = 0;
      let total = 0;
      root.querySelectorAll('tbody tr').forEach((tr) => {
        const cells = tr.querySelectorAll('td');
        if (cells.length < 4) return; // loading placeholder rows
        total += 1;
        const text = tr.textContent.toLowerCase();
        const label = (cells[3].textContent || '').toLowerCase();
        const ok = words.every((w) => text.includes(w)) && (!status || label.includes(status));
        tr.hidden = !ok;
        if (ok) shown += 1;
      });
      setCounts((c) => (c.shown === shown && c.total === total ? c : { shown, total }));
    };
    apply();
    const watcher = new MutationObserver(apply);
    watcher.observe(root, { childList: true, subtree: true });
    return () => watcher.disconnect();
  }, [query, status]);

  const filtering = query.trim() !== '' || status !== '';

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <PageHeader eyebrow="Steps 3 and 4" title="Check" subtitle="Work that needs you is at the top. Everything else is marked automatically." />

      <section className="mb-8">
        <h2 className="font-display text-xl text-[var(--ink)] mb-3">Needs you</h2>
        <ReviewQueue key={`q${ver}`} embedded onChanged={refresh} />
      </section>

      <details className="card-surface rounded-xl p-4 mb-8">
        <summary className="cursor-pointer text-sm font-medium text-[var(--ink)]">Upload many copies at once</summary>
        <div className="mt-3"><BulkUpload onDone={refresh} /></div>
      </details>

      <section>
        <h2 className="font-display text-xl text-[var(--ink)] mb-3">All submissions</h2>
        <div className="flex gap-2 flex-wrap items-center mb-3">
          <input
            type="search"
            aria-label="Search submissions by name, roll number, assignment or subject"
            className={`${inputCls} max-w-xs`}
            placeholder="Search name, roll no., assignment…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select aria-label="Filter by status" className={`${inputCls} max-w-[11rem]`} value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {filtering && (
            <button type="button" onClick={() => { setQuery(''); setStatus(''); }} className="text-xs text-[var(--muted)] hover:text-[var(--ink)] underline">
              Clear
            </button>
          )}
          <span className="text-xs text-[var(--muted)]" aria-live="polite">
            {counts.total > 0 ? `Showing ${counts.shown} of ${counts.total} on this tab` : ''}
          </span>
        </div>
        <StatsOverview key={`s${ver}`} />
        <div ref={listRef}>
          <CopyChecking key={`c${ver}`} />
        </div>
        {filtering && counts.total > 0 && counts.shown === 0 && (
          <p className="text-sm text-[var(--muted)] text-center py-6">Nothing matches that search.</p>
        )}
      </section>
    </div>
  );
}