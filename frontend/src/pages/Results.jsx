import Reports from './Reports';
import Analytics from './Analytics';

export default function Results() {
  return (
    <>
      <Reports />
      <details className="max-w-5xl mx-auto px-6 pb-10 no-print">
        <summary className="cursor-pointer text-sm text-[var(--muted)]">Overall analytics (all assignments)</summary>
        <Analytics />
      </details>
    </>
  );
}
