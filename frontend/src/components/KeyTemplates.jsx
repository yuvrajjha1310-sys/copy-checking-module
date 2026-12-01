import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ghostBtn, inputCls } from './ui';

// Save the current questions as a reusable key, or load a saved one into the form.
export default function KeyTemplates({ questions, setQuestions, onInfo }) {
  const [list, setList] = useState([]);
  const [sel, setSel] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api('/key-templates').then(setList).catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function use(id) {
    setSel(id);
    const t = list.find((x) => String(x.id) === String(id));
    if (!t) return;
    if (questions.length && !window.confirm('Replace the questions in this form with the saved key?')) {
      setSel('');
      return;
    }
    setQuestions(
      t.questions.map((q) => ({
        text: q.text,
        marks: q.marks,
        correctAnswer: q.correctAnswer || '',
        checklist: Array.isArray(q.checklist) ? q.checklist.join('\n') : q.checklist || '',
      }))
    );
    onInfo?.(`Loaded saved key "${t.name}" (${t.questions.length} questions).`);
  }

  async function save() {
    if (!questions.length) return window.alert('Add some questions first.');
    const name = window.prompt('Name for this saved key (for example: Networking basics, unit 1):');
    if (!name || !name.trim()) return;
    setBusy(true);
    try {
      await api('/key-templates', { method: 'POST', body: { name: name.trim(), questions } });
      load();
      onInfo?.(`Saved as "${name.trim()}". You can reuse it in any assignment.`);
    } catch (err) {
      window.alert(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const t = list.find((x) => String(x.id) === String(sel));
    if (!t || !window.confirm(`Delete the saved key "${t.name}"?`)) return;
    try {
      await api(`/key-templates/${t.id}`, { method: 'DELETE' });
      setSel('');
      load();
    } catch (err) {
      window.alert(err.message);
    }
  }

  return (
    <span className="flex items-center gap-2 flex-wrap">
      <select value={sel} onChange={(e) => use(e.target.value)} className={`${inputCls} !w-auto`} aria-label="Use a saved key">
        <option value="">Use a saved key…</option>
        {list.map((t) => (
          <option key={t.id} value={t.id}>{t.name} ({t.questions.length} Q)</option>
        ))}
      </select>
      {sel && <button type="button" onClick={remove} className="text-xs text-[var(--muted)] hover:text-[var(--accent)]">Delete</button>}
      <button type="button" onClick={save} disabled={busy} className={ghostBtn}>Save as template</button>
    </span>
  );
}
