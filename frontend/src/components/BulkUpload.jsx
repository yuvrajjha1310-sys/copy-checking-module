import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ErrorBox, Label, ghostBtn, inputCls, primaryBtn } from './ui';

const OUTCOME = {
  marked: 'Marked and shown to student',
  held: 'Marked, held until release',
  review: 'Needs you',
  unreadable: 'Could not read the file',
  nokey: 'No answer key',
  unmatched: 'No student matched',
  failed: 'Failed',
};

export default function BulkUpload({ onDone }) {
  const [assignments, setAssignments] = useState([]);
  const [id, setId] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/assignments').then((a) => {
      setAssignments(a);
      if (a[0]) setId(String(a[0].id));
    }).catch((e) => setError(e.message));
  }, []);

  async function upload() {
    setError('');
    setBusy(true);
    try {
      const form = new FormData();
      files.forEach((f) => form.append('files', f));
      const r = await api(`/assignments/${id}/bulk-submit`, { method: 'POST', form });
      setResults(r.results);
      setFiles([]);
      if (onDone) onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-xs text-[var(--muted)] mb-3">
        Choose many files at once (PDF, DOCX, TXT or photos of handwriting). Each file name must contain the student's roll number, for example <span className="font-mono">048102024_answers.pdf</span>. Up to 60 files.
      </p>
      {assignments.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Create an assignment first.</p>
      ) : (
        <>
          <div className="max-w-sm mb-3">
            <Label>Assignment</Label>
            <select className={inputCls} value={id} onChange={(e) => setId(e.target.value)}>
              {assignments.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <label className={`${ghostBtn} cursor-pointer`}>
              Choose files
              <input type="file" multiple accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp" className="hidden" onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 60))} />
            </label>
            <span className="text-xs text-[var(--muted)]">{files.length ? `${files.length} file(s) chosen` : 'No files chosen'}</span>
            <button onClick={upload} disabled={!files.length || busy} className={primaryBtn}>
              {busy && <span className="spinner" />}{busy ? 'Marking… this can take a while' : 'Upload and mark'}
            </button>
          </div>
        </>
      )}
      <div className="mt-2"><ErrorBox message={error} /></div>
      {results && (
        <table className="w-full text-xs mt-4">
          <tbody className="divide-y divide-[var(--border)]">
            {results.map((r, i) => (
              <tr key={i}>
                <td className="py-1.5 pr-3 font-mono break-all">{r.file}</td>
                <td className="py-1.5 pr-3">{r.student || '—'}</td>
                <td className="py-1.5">{OUTCOME[r.outcome] || r.outcome}{r.marks !== undefined ? `: ${r.marks}` : ''}{r.note ? ` (${r.note})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
