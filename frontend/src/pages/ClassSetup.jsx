import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { downloadCsv, parseCsv } from '../lib/csv';
import { Empty, ErrorBox, PageHeader, Spinner, ghostBtn, primaryBtn } from '../components/ui';

const HEADS = { name: 'name', email: 'email', roll: 'rollNo', rollno: 'rollNo', 'roll no': 'rollNo', 'roll number': 'rollNo', section: 'section', class: 'section' };

export default function ClassSetup() {
  const [students, setStudents] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { created, skipped }
  const [busy, setBusy] = useState(false);
  const [resets, setResets] = useState({}); // id -> new password

  const load = useCallback(() => {
    api('/students').then(setStudents).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setResult(null);
    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) throw new Error('The file needs a header row and at least one student.');
      const keys = rows[0].map((h) => HEADS[h.trim().toLowerCase()] || null);
      if (!keys.includes('name') || !keys.includes('email') || !keys.includes('rollNo')) {
        throw new Error('The first row must have the columns: name, email, rollNo (and optionally section).');
      }
      const body = rows.slice(1).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]]).filter(([k]) => k)));
      setBusy(true);
      setResult(await api('/students/import', { method: 'POST', body: { rows: body } }));
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reset(s) {
    if (!window.confirm(`Reset the password for ${s.name}? The old password stops working.`)) return;
    try {
      const r = await api(`/students/${s.id}/reset-password`, { method: 'POST' });
      setResets((m) => ({ ...m, [s.id]: r.password }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 animate-page-in">
      <PageHeader eyebrow="Teacher" title="Class setup" subtitle="Add a whole class from a CSV file. Each student gets a temporary password to give them.">
        <label className={`${primaryBtn} cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
          {busy ? 'Importing…' : 'Import students (CSV)'}
          <input type="file" accept=".csv,text/csv" className="hidden" onChange={onFile} />
        </label>
      </PageHeader>
      <p className="text-xs text-[var(--muted)] -mt-4 mb-5">CSV columns: <span className="font-mono">name, email, rollNo, section</span> (section is optional).</p>
      <ErrorBox message={error} />

      {result && (
        <div className="card-surface rounded-xl p-4 mb-6 animate-fade-up">
          <p className="text-sm text-[var(--ink)]">Created {result.created.length} account(s){result.skipped.length ? `, skipped ${result.skipped.length}` : ''}.</p>
          {result.created.length > 0 && (
            <>
              <p className="text-xs text-[var(--muted)] mt-1">These passwords are shown only now. Download them and hand them out; students can sign in with them.</p>
              <button
                className={`${ghostBtn} mt-2`}
                onClick={() => downloadCsv('student-logins.csv', [['name', 'email', 'rollNo', 'section', 'temporary password'], ...result.created.map((c) => [c.name, c.email, c.rollNo, c.section, c.password])])}
              >
                Download login details (CSV)
              </button>
            </>
          )}
          {result.skipped.length > 0 && (
            <ul className="text-xs text-[var(--muted)] mt-3 list-disc pl-4">
              {result.skipped.map((s, i) => <li key={i}>{s.who}: {s.reason}</li>)}
            </ul>
          )}
        </div>
      )}

      {students === null ? <Spinner /> : students.length === 0 ? (
        <Empty>No students yet. Import a CSV, or students can create their own accounts.</Empty>
      ) : (
        <div className="rounded-lg overflow-x-auto card-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                <th scope="col" className="px-4 py-3">Roll no.</th><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Email</th><th scope="col" className="px-4 py-3">Section</th><th scope="col" className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {students.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-mono">{s.rollNo}</td>
                  <td className="px-4 py-3">{s.name}</td>
                  <td className="px-4 py-3 text-[var(--muted)]">{s.email}</td>
                  <td className="px-4 py-3 text-[var(--muted)]">{s.section || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    {resets[s.id] ? (
                      <span className="text-xs">New password: <span className="font-mono text-[var(--accent)]">{resets[s.id]}</span></span>
                    ) : (
                      <button onClick={() => reset(s)} className="text-xs text-[var(--muted)] hover:text-[var(--ink)]">Reset password</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
