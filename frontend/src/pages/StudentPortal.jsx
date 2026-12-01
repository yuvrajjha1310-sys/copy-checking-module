import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { Empty, ErrorBox, Modal, PageHeader, Spinner, StatusChip, ghostBtn, primaryBtn } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import FeedbackPanel from '../components/FeedbackPanel';

export default function StudentPortal() {
  const { user } = useAuth();
  const [assignments, setAssignments] = useState(null);
  const [mine, setMine] = useState([]);
  const [error, setError] = useState('');
  const [target, setTarget] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const [a, m] = await Promise.all([api('/assignments'), api('/my-submissions')]);
      setAssignments(a);
      setMine(m);
      setError('');
    } catch (e) {
      setError(e.message);
      setAssignments((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const isOpenToResubmit = (s) =>
    s && (['PENDING', 'AUTO_CHECKED'].includes(s.status) || s.checkerName === 'AI Auto-check');

  return (
    <div className="max-w-5xl mx-auto px-6 py-10 animate-page-in relative z-10">
      <PageHeader
        eyebrow="Student portal"
        title={`Hello, ${user.name.split(' ')[0]}`}
        subtitle={`Roll no. ${user.rollNo || '—'} · submit your work and track it here.`}
      />
      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}
      {notice && (
        <p role="status" className="mb-4 text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2">
          {notice}
        </p>
      )}

      <h2 className="font-display text-xl mb-3">Assignments</h2>
      {assignments === null ? (
        <Spinner />
      ) : assignments.length === 0 ? (
        <Empty>No assignments have been posted yet.</Empty>
      ) : (
        <div className="grid md:grid-cols-2 gap-4 mb-10">
          {assignments.map((a, i) => {
            const sub = a.mySubmission;
            const late = a.deadline && new Date() > new Date(a.deadline);
            const locked = sub && !isOpenToResubmit(sub);
            const used = sub?.attempts || 0;
            const max = a.maxAttempts || 3;
            const closedLate = late && a.allowLate === false && !sub;
            const resubmitBlock = sub && !locked ? (late ? 'Resubmitting is closed after the deadline.' : used >= max ? `You have used all ${max} attempt(s).` : '') : '';
            return (
              <div key={a.id} className="card-surface rounded-xl p-5 animate-fade-up" style={{ animationDelay: `${i * 50}ms` }}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--muted)]">{a.subject.name}</p>
                    <h3 className="font-display text-lg leading-snug">{a.title}</h3>
                  </div>
                  {sub && <StatusChip status={sub.status === 'AUTO_CHECKED' ? 'PENDING' : sub.status} />}
                </div>
                {a.description && <p className="text-sm text-[var(--muted)] mt-2 line-clamp-3">{a.description}</p>}
                <p className="text-xs text-[var(--muted)] mt-3">
                  {a.maxMarks} marks · min {a.minWords} words ·{' '}
                  <span className={late && !sub ? 'text-[var(--accent)] font-medium' : ''}>
                    {a.deadline ? `due ${fmtDate(a.deadline)}${late ? ' (past due)' : ''}` : 'no deadline'}
                  </span>
                  {a.allowLate === false && ' · no late work'}
                  {sub && ` · attempt ${used} of ${max}`}
                </p>
                <div className="mt-4">
                  {locked ? (
                    <span className="text-xs text-[var(--muted)]">Your teacher is checking this, so it can't be changed.</span>
                  ) : closedLate ? (
                    <span className="text-xs text-[var(--muted)]">The deadline has passed. This assignment does not accept late work.</span>
                  ) : resubmitBlock ? (
                    <span className="text-xs text-[var(--muted)]">{resubmitBlock}</span>
                  ) : (
                    <button onClick={() => setTarget(a)} className={sub ? ghostBtn : primaryBtn}>
                      {sub ? `Resubmit (${max - used} left)` : 'Submit work'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <h2 className="font-display text-xl mb-3">My submissions</h2>
      {assignments === null ? null : mine.length === 0 ? (
        <Empty>You haven't submitted anything yet.</Empty>
      ) : (
        <div className="rounded-lg overflow-x-auto card-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                <th scope="col" className="px-4 py-3">Assignment</th>
                <th scope="col" className="px-4 py-3">Submitted</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">Marks</th>
                <th scope="col" className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {mine.map((s) => (
                <Fragment key={s.id}>
                <tr>
                  <td className="px-4 py-3">
                    <div className="font-medium">{s.assignmentTitle}</div>
                    <div className="text-xs text-[var(--muted)]">{s.subject}</div>
                  </td>
                  <td className="px-4 py-3 text-[var(--muted)]">{fmtDate(s.submittedAt)}</td>
                  <td className="px-4 py-3">
                    <StatusChip status={s.status === 'AUTO_CHECKED' ? 'PENDING' : s.status} />
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {s.status === 'RETURNED' && s.marksObtained != null ? `${s.marksObtained}/${s.maxMarks}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-[var(--muted)] max-w-xs whitespace-pre-line">
                    {s.status === 'RETURNED' ? s.remarks || '—' : 'Shown once returned'}
                  </td>
                </tr>
                {s.status === 'RETURNED' && (
                  <tr>
                    <td colSpan={5} className="px-4 pb-3 pt-0"><FeedbackPanel s={s} onChanged={load} /></td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {target && (
        <SubmitModal
          assignment={target}
          onClose={() => setTarget(null)}
          onDone={(msg) => {
            setTarget(null);
            setNotice(msg);
            load();
          }}
        />
      )}
    </div>
  );
}

function SubmitModal({ assignment, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const late = assignment.deadline && new Date() > new Date(assignment.deadline);

  async function submit(e) {
    e.preventDefault();
    if (!file) return setError('Choose a PDF, DOCX, TXT or photo file first.');
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const out = await api(`/assignments/${assignment.id}/submit`, { method: 'POST', form });
      onDone(out?.message || 'Your work was received.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={assignment.title} onClose={onClose}>
      {(close) => (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-xs text-[var(--muted)]">
            {assignment.subject.name} · {assignment.maxMarks} marks
          </p>
          {late && (
            <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-md px-3 py-2">
              The deadline has passed. You can still submit, but it will be marked as late.
            </p>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm"
          />
          <p className="text-xs text-[var(--muted)]">PDF, DOCX or TXT, or a photo of handwritten pages (JPG, PNG), up to 15 MB. For several handwritten pages, combine them into one PDF.</p>
          <ErrorBox message={error} />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={close} className="btn px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--ink)]">
              Cancel
            </button>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy && <span className="spinner" />}
              {busy ? 'Uploading…' : 'Submit'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
