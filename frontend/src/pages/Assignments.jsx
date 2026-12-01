import { useCallback, useEffect, useState } from 'react';
import { api, fmtDate } from '../lib/api';
import { Empty, ErrorBox, Label, Modal, PageHeader, Spinner, ghostBtn, inputCls, primaryBtn } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import KeyTemplates from '../components/KeyTemplates';

export default function Assignments() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState(null); // null = closed, {} = new, {...assignment} = edit
  const [showSubjects, setShowSubjects] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [a, s] = await Promise.all([api('/assignments'), api('/subjects')]);
      setItems(a);
      setSubjects(s);
      setError('');
    } catch (e) {
      setError(e.message);
      setItems((p) => p ?? []);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function remove(a) {
    if (!window.confirm(`Delete "${a.title}"?`)) return;
    try {
      await api(`/assignments/${a.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function edit(a) {
    setError('');
    try {
      setForm(await api(`/assignments/${a.id}`));
    } catch (e) {
      setError(e.message);
    }
  }

  async function recheck(a) {
    if (!window.confirm(`Re-check all unmarked submissions for "${a.title}"? Marks you already saved are not touched.`)) return;
    setBusyId(a.id);
    setError('');
    setNotice('');
    try {
      const r = await api(`/assignments/${a.id}/recheck`, { method: 'POST' });
      setNotice(`Re-checked ${r.checked} of ${r.total} submissions${r.skipped ? ` (${r.skipped} skipped)` : ''}.`);
      load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-10 animate-page-in relative z-10">
      <PageHeader eyebrow="Module — Evaluation" title="Assignments" subtitle="Add questions, answers and a checklist once; student work is auto-checked against them.">
        <button onClick={() => setShowSubjects(true)} className={ghostBtn}>
          Subjects
        </button>
        <button onClick={() => setForm({})} className={primaryBtn}>
          + New assignment
        </button>
      </PageHeader>
      {error && (
        <div className="mb-4">
          <ErrorBox message={error} />
        </div>
      )}
      {notice && (
        <p className="mb-4 text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-3 py-2">{notice}</p>
      )}
      {items === null ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty>No assignments yet. Add a subject, then create your first assignment.</Empty>
      ) : (
        <div className="rounded-lg overflow-x-auto card-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)] border-b border-[var(--border)]">
                <th scope="col" className="px-4 py-3">Title</th>
                <th scope="col" className="px-4 py-3">Subject</th>
                <th scope="col" className="px-4 py-3">Questions</th>
                <th scope="col" className="px-4 py-3">Marks</th>
                <th scope="col" className="px-4 py-3">Deadline</th>
                <th scope="col" className="px-4 py-3">Submissions</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-medium">{a.title}</td>
                  <td className="px-4 py-3 text-[var(--muted)]">{a.subject.name}</td>
                  <td className="px-4 py-3 font-mono">{a._count?.questions ?? 0}</td>
                  <td className="px-4 py-3 font-mono">{a.maxMarks}</td>
                  <td className="px-4 py-3 text-[var(--muted)]">
                    {a.deadline ? fmtDate(a.deadline) : '—'}
                    {a.latePenaltyPercent > 0 && <span className="block text-xs">late: −{a.latePenaltyPercent}%</span>}
                  </td>
                  <td className="px-4 py-3 font-mono">{a._count?.submissions ?? 0}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                    <button onClick={() => edit(a)} className="btn text-xs text-[var(--muted)] hover:text-[var(--ink)] hover:underline">
                      Edit
                    </button>
                    <button
                      onClick={() => recheck(a)}
                      disabled={busyId === a.id || !(a._count?.submissions > 0)}
                      className="btn text-xs text-[var(--muted)] hover:text-[var(--ink)] hover:underline disabled:opacity-40"
                    >
                      {busyId === a.id ? 'Re-checking…' : 'Re-check all'}
                    </button>
                    <button onClick={() => remove(a)} className="btn text-xs text-[var(--muted)] hover:text-[var(--accent)] hover:underline">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {form && (
        <AssignmentForm
          subjects={subjects}
          initial={form}
          onClose={() => setForm(null)}
          onDone={(msg) => {
            setForm(null);
            if (msg) setNotice(msg);
            load();
          }}
        />
      )}
      {showSubjects && (
        <SubjectsModal subjects={subjects} isAdmin={user.role === 'ADMIN'} onChange={load} onClose={() => setShowSubjects(false)} />
      )}
    </div>
  );
}

// "subnet:2, router, gateway:3"  ->  [{word, weight}]
function parseKeywordText(text) {
  return text
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const [word, w] = t.split(':');
      const weight = Number(w);
      return { word: word.trim(), weight: Number.isFinite(weight) && weight > 0 ? weight : 1 };
    })
    .filter((k) => k.word);
}

function keywordsToText(k) {
  if (!Array.isArray(k)) return '';
  return k.map((x) => (x.weight && x.weight !== 1 ? `${x.word}:${x.weight}` : x.word)).join(', ');
}

// ISO date -> value for <input type="datetime-local"> in local time
function toLocalInput(v) {
  if (!v) return '';
  const d = new Date(v);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const blankQuestion = () => ({ text: '', marks: 10, correctAnswer: '', checklist: '' });

function AssignmentForm({ subjects, initial, onClose, onDone }) {
  const editing = !!initial.id;
  const [f, setF] = useState({
    title: initial.title ?? '',
    subjectId: initial.subjectId ?? subjects[0]?.id ?? '',
    description: initial.description ?? '',
    maxMarks: initial.maxMarks ?? 100,
    deadline: toLocalInput(initial.deadline),
    latePenaltyPercent: initial.latePenaltyPercent ?? 0,
    holdMarks: initial.holdMarks ?? false,
    maxAttempts: initial.maxAttempts ?? 3,
    allowLate: initial.allowLate ?? true,
    minWords: initial.minWords ?? 50,
    plagiarismThreshold: initial.plagiarismThreshold ?? 70,
    modelAnswer: initial.modelAnswer ?? '',
    keywords: keywordsToText(initial.keywords),
  });
  const [questions, setQuestions] = useState(
    (initial.questions || []).map((q) => ({
      text: q.text,
      marks: q.marks,
      correctAnswer: q.correctAnswer ?? '',
      checklist: Array.isArray(q.checklist) ? q.checklist.join('\n') : '',
    }))
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [keyInfo, setKeyInfo] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Teacher uploads one answer-key file (PDF, DOCX or TXT); questions are filled in automatically.
  async function importKey(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (questions.length && !window.confirm('This will replace the questions already in the form. Continue?')) return;
    setError('');
    setKeyInfo('');
    setReading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const out = await api('/assignments/parse-key', { method: 'POST', form });
      setQuestions(
        out.questions.map((q) => ({
          text: q.text,
          marks: q.marks,
          correctAnswer: q.correctAnswer || '',
          checklist: Array.isArray(q.checklist) ? q.checklist.join('\n') : '',
          notes: q.notes || '',
        }))
      );
      setKeyInfo(
        `Read ${out.questions.length} question${out.questions.length === 1 ? '' : 's'} ${out.usedAI ? 'using AI' : 'using the built-in reader'}. Please review before saving.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setReading(false);
    }
  }

  const setQ = (i, k, v) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, [k]: v } : q)));
  const removeQ = (i) => setQuestions((qs) => qs.filter((_, j) => j !== i));
  const moveQ = (i, dir) =>
    setQuestions((qs) => {
      const j = i + dir;
      if (j < 0 || j >= qs.length) return qs;
      const copy = [...qs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  const total = questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = {
        title: f.title,
        subjectId: Number(f.subjectId),
        description: f.description,
        maxMarks: Number(f.maxMarks),
        minWords: Number(f.minWords),
        plagiarismThreshold: Number(f.plagiarismThreshold),
        latePenaltyPercent: Number(f.latePenaltyPercent) || 0,
        holdMarks: !!f.holdMarks,
        maxAttempts: Number(f.maxAttempts) || 3,
        allowLate: !!f.allowLate,
        deadline: f.deadline ? new Date(f.deadline).toISOString() : null,
        modelAnswer: f.modelAnswer,
        keywords: parseKeywordText(f.keywords),
        questions: questions.map((q) => ({
          text: q.text,
          marks: Number(q.marks),
          correctAnswer: q.correctAnswer,
          checklist: q.checklist,
        })),
      };
      if (editing) {
        await api(`/assignments/${initial.id}`, { method: 'PATCH', body });
        const hasWork = window.confirm('Saved. Re-check the existing unmarked submissions against the updated answer key now?');
        if (hasWork) {
          const r = await api(`/assignments/${initial.id}/recheck`, { method: 'POST' });
          onDone(`Saved. Re-checked ${r.checked} of ${r.total} submissions.`);
          return;
        }
        onDone('Assignment saved.');
      } else {
        await api('/assignments', { method: 'POST', body });
        onDone('Assignment created.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit assignment' : 'New assignment'} wide onClose={onClose}>
      {(close) =>
        subjects.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">Add a subject first (use the Subjects button), then come back.</p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Title</Label>
                <input required className={inputCls} value={f.title} onChange={set('title')} />
              </div>
              <div>
                <Label>Subject</Label>
                <select className={inputCls} value={f.subjectId} onChange={set('subjectId')}>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id} className="text-black">
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label>Instructions for students</Label>
              <textarea rows={2} className={inputCls} value={f.description} onChange={set('description')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{questions.length ? 'Total marks' : 'Max marks'}</Label>
                {questions.length ? (
                  <input disabled className={inputCls} value={total} readOnly />
                ) : (
                  <input type="number" min="1" className={inputCls} value={f.maxMarks} onChange={set('maxMarks')} />
                )}
              </div>
              <div>
                <Label>Deadline</Label>
                <input type="datetime-local" className={inputCls} value={f.deadline} onChange={set('deadline')} />
              </div>
            </div>
            <details className="rounded-md border border-[var(--border)] p-3">
              <summary className="cursor-pointer text-sm text-[var(--muted)]">Advanced options (optional)</summary>
              <div className="grid grid-cols-3 gap-3 mt-3">
                <div>
                  <Label>Min words</Label>
                  <input type="number" min="0" className={inputCls} value={f.minWords} onChange={set('minWords')} />
                </div>
                <div>
                  <Label>Copy flag (%)</Label>
                  <input type="number" min="1" max="100" className={inputCls} value={f.plagiarismThreshold} onChange={set('plagiarismThreshold')} />
                </div>
                <div>
                  <Label>Late penalty (%)</Label>
                  <input type="number" min="0" max="100" className={inputCls} value={f.latePenaltyPercent} onChange={set('latePenaltyPercent')} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3 items-end">
                <div>
                  <Label>Attempts allowed</Label>
                  <input type="number" min="1" max="10" className={inputCls} value={f.maxAttempts} onChange={set('maxAttempts')} />
                </div>
                <label className="flex items-start gap-2 text-xs text-[var(--ink)] pb-2">
                  <input type="checkbox" checked={!!f.allowLate} onChange={(e) => setF((x) => ({ ...x, allowLate: e.target.checked }))} className="mt-0.5" />
                  Accept late work (marked late, with the late penalty)
                </label>
              </div>
              <p className="text-xs text-[var(--muted)] mt-2">Students can resubmit only before the deadline, up to the attempts allowed.</p>
              <label className="flex items-start gap-2 text-xs text-[var(--ink)] mt-3">
                <input type="checkbox" checked={!!f.holdMarks} onChange={(e) => setF((x) => ({ ...x, holdMarks: e.target.checked }))} className="mt-0.5" />
                Hold marks until I release them. Students see marks only after I press Release in Results.
              </label>
            </details>

            <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[var(--muted)]">
                  Questions and answer key (private, students never see the answers). The answer key is optional: if you skip it, the AI marks using its own knowledge and sends every copy to you to confirm. Students should write answers as Q1, Q2… in their file.
                </p>
                <span className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                  <KeyTemplates questions={questions} setQuestions={setQuestions} onInfo={setKeyInfo} />
                  <label className={`${ghostBtn} cursor-pointer ${reading ? 'opacity-50 pointer-events-none' : ''}`}>
                    {reading ? 'Reading…' : 'Upload answer key'}
                    <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={importKey} disabled={reading} />
                  </label>
                  <button type="button" onClick={() => setQuestions((qs) => [...qs, blankQuestion()])} className={ghostBtn}>
                    + Add question
                  </button>
                </span>
              </div>
              {keyInfo && <p className="text-xs text-emerald-600 dark:text-emerald-400">{keyInfo}</p>}
              {questions.length === 0 && <p className="text-xs text-[var(--muted)]">No questions yet. Upload your answer key (PDF, DOCX or TXT) and they are filled in for you, or add them by hand.</p>}
              {questions.map((q, i) => (
                <div key={i} className="rounded-md border border-[var(--border)] p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">Question {i + 1}</p>
                    <span className="flex items-center gap-3 text-xs text-[var(--muted)]">
                      <button type="button" onClick={() => moveQ(i, -1)} disabled={i === 0} className="btn hover:text-[var(--ink)] disabled:opacity-30">
                        ↑
                      </button>
                      <button type="button" onClick={() => moveQ(i, 1)} disabled={i === questions.length - 1} className="btn hover:text-[var(--ink)] disabled:opacity-30">
                        ↓
                      </button>
                      <button type="button" onClick={() => removeQ(i)} className="btn hover:text-[var(--accent)] hover:underline">
                        Remove
                      </button>
                    </span>
                  </div>
                  {q.notes && <p className="text-xs text-amber-600 dark:text-amber-400">{q.notes}</p>}
                  <div className="grid sm:grid-cols-[1fr_6rem] gap-2">
                    <div>
                      <Label>Question</Label>
                      <textarea required rows={2} className={inputCls} value={q.text} onChange={(e) => setQ(i, 'text', e.target.value)} />
                    </div>
                    <div>
                      <Label>Marks</Label>
                      <input required type="number" min="1" className={inputCls} value={q.marks} onChange={(e) => setQ(i, 'marks', e.target.value)} />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div>
                      <Label>Correct answer</Label>
                      <textarea rows={3} className={inputCls} value={q.correctAnswer} onChange={(e) => setQ(i, 'correctAnswer', e.target.value)} />
                    </div>
                    <div>
                      <Label>Checklist (one point per line)</Label>
                      <textarea rows={3} className={inputCls} value={q.checklist} onChange={(e) => setQ(i, 'checklist', e.target.value)} placeholder={'defines a subnet\nmentions subnet mask'} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <details className="rounded-md border border-[var(--border)] p-3" open={!!(f.modelAnswer || f.keywords) && !questions.length}>
              <summary className="cursor-pointer text-xs text-[var(--muted)]">Whole-assignment model answer and keywords (optional)</summary>
              <div className="space-y-3 mt-3">
                <div>
                  <Label>Model answer</Label>
                  <textarea rows={4} className={inputCls} value={f.modelAnswer} onChange={set('modelAnswer')} />
                </div>
                <div>
                  <Label>Keywords (comma separated, optional weight like subnet:2)</Label>
                  <textarea rows={2} className={inputCls} value={f.keywords} onChange={set('keywords')} placeholder="subnet:2, router, gateway" />
                </div>
              </div>
            </details>

            <ErrorBox message={error} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="btn px-3 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--ink)]">
                Cancel
              </button>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy && <span className="spinner" />}
                {busy ? 'Saving…' : editing ? 'Save changes' : 'Create assignment'}
              </button>
            </div>
          </form>
        )
      }
    </Modal>
  );
}

function SubjectsModal({ subjects, isAdmin, onChange, onClose }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/subjects', { method: 'POST', body: { name, code } });
      setName('');
      setCode('');
      onChange();
    } catch (err) {
      setError(err.message);
    }
  }
  async function del(s) {
    setError('');
    try {
      await api(`/subjects/${s.id}`, { method: 'DELETE' });
      onChange();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Modal title="Subjects" onClose={onClose}>
      <form onSubmit={add} className="flex gap-2 mb-3">
        <input required placeholder="Name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Code" className={`${inputCls} max-w-24`} value={code} onChange={(e) => setCode(e.target.value)} />
        <button className={primaryBtn}>Add</button>
      </form>
      <ErrorBox message={error} />
      <ul className="divide-y divide-[var(--border)] mt-2">
        {subjects.length === 0 && <li className="py-3 text-sm text-[var(--muted)]">No subjects yet.</li>}
        {subjects.map((s) => (
          <li key={s.id} className="py-2 flex items-center justify-between text-sm">
            <span>
              {s.name} {s.code && <span className="text-xs text-[var(--muted)] font-mono">({s.code})</span>}
            </span>
            <span className="flex items-center gap-3 text-xs text-[var(--muted)]">
              {s._count?.assignments ?? 0} assignments
              {isAdmin && (
                <button onClick={() => del(s)} className="btn hover:text-[var(--accent)] hover:underline">
                  Delete
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
