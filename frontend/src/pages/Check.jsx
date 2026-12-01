import { useState } from 'react';
import { PageHeader } from '../components/ui';
import ReviewQueue from './ReviewQueue';
import CopyChecking from './CopyChecking';
import StatsOverview from '../components/StatsOverview';
import BulkUpload from '../components/BulkUpload';

export default function Check() {
  const [ver, setVer] = useState(0); // bump to refresh the lists
  const refresh = () => setVer((v) => v + 1);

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
        <StatsOverview key={`s${ver}`} />
        <CopyChecking key={`c${ver}`} />
      </section>
    </div>
  );
}
