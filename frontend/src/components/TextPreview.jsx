import { useEffect, useState } from 'react';
import { API_BASE, api } from '../lib/api';
import { ErrorBox, primaryBtn } from './ui';

// Original file next to the text the AI read from it. The teacher can fix misread
// words and mark the copy again.
export default function TextPreview({ id, fileType, fileName, hasFile, onSaved }) {
  const [text, setText] = useState(null);
  const [orig, setOrig] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const isImg = (fileType || '').startsWith('image/');
  const isPdf = fileType === 'application/pdf';

  useEffect(() => {
    let made = '';
    let gone = false;
    api(`/submissions/${id}/text`)
      .then((d) => {
        if (gone) return;
        setText(d.text || '');
        setOrig(d.text || '');
      })
      .catch((e) => !gone && setError(e.message));
    if (hasFile && (isImg || isPdf)) {
      fetch(`${API_BASE}/submissions/${id}/copy`, { credentials: 'include' })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('no file'))))
        .then((b) => {
          if (gone) return;
          made = URL.createObjectURL(b);
          setUrl(made);
        })
        .catch(() => {});
    }
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, hasFile, isImg, isPdf]);

  async function save() {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await api(`/submissions/${id}/text`, { method: 'PATCH', body: { text } });
      await api(`/submissions/${id}/auto-check`, { method: 'POST' });
      setOrig(text);
      setNote('Text saved and the copy was marked again.');
      if (onSaved) onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="text-sm rounded-md border border-[var(--border)] p-3" open={isImg}>
      <summary className="cursor-pointer text-[var(--ink)] font-medium">Original file and the text the AI read</summary>
      <p className="text-xs text-[var(--muted)] mt-2">
        Handwriting can be misread. Compare the two sides, fix any wrong words, then press Save and mark again.
      </p>
      <div className="grid md:grid-cols-2 gap-3 mt-3">
        <div className="min-w-0">
          <p className="text-xs text-[var(--muted)] mb-1">Original{fileName ? `: ${fileName}` : ''}</p>
          <div className="rounded-md border border-[var(--border)] max-h-[50vh] overflow-auto flex items-center justify-center min-h-24">
            {url && isImg && <img src={url} alt={`Submitted file ${fileName || ''}`} className="max-w-full" />}
            {url && isPdf && <iframe src={url} title="Submitted PDF" className="w-full h-[50vh]" />}
            {!url && (
              <p className="text-xs text-[var(--muted)] p-4 text-center">
                {hasFile && (isImg || isPdf) ? 'Loading the original…' : 'This file type has no preview. Use "Open submitted file" below.'}
              </p>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <label htmlFor={`ocr-text-${id}`} className="block text-xs text-[var(--muted)] mb-1">Text the AI read (you can edit it)</label>
          <textarea
            id={`ocr-text-${id}`}
            rows={12}
            disabled={text === null}
            value={text ?? 'Loading…'}
            onChange={(e) => setText(e.target.value)}
            className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm font-mono"
          />
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <button type="button" onClick={save} disabled={busy || text === null || text === orig || !String(text).trim()} className={primaryBtn}>
              {busy && <span className="spinner" />}Save and mark again
            </button>
            {note && <span role="status" className="text-xs text-emerald-600 dark:text-emerald-400">{note}</span>}
          </div>
        </div>
      </div>
      <div className="mt-2"><ErrorBox message={error} /></div>
    </details>
  );
}
