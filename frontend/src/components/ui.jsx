import { useEffect, useId, useRef, useState } from 'react';
import { STATUS_STYLES } from '../lib/api';

export const inputCls =
  'input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none';
export const primaryBtn =
  'btn btn-primary focus-ring rounded-md bg-[var(--accent)] text-white text-sm font-medium px-4 py-2 hover:opacity-90 disabled:opacity-60 inline-flex items-center justify-center gap-2';
export const ghostBtn =
  'btn focus-ring rounded-md border border-[var(--border)] text-sm font-medium px-3 py-2 text-[var(--muted)] hover:text-[var(--ink)]';

export function StatusChip({ status }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.PENDING;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${s.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function ErrorBox({ message, onRetry }) {
  if (!message) return null;
  return (
    <p role="alert" className="animate-toast-in text-sm text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn focus-ring rounded-md border border-[var(--accent)]/40 px-2 py-0.5 text-xs font-medium">
          Try again
        </button>
      )}
    </p>
  );
}

export function Skeleton({ className = 'h-5 w-24' }) {
  return <span aria-hidden="true" className={`inline-block rounded bg-[var(--border)] animate-pulse ${className}`} />;
}

export function Label({ children }) {
  return <label className="block text-xs font-medium text-[var(--muted)] mb-1">{children}</label>;
}

export function Spinner() {
  return (
    <div role="status" className="py-16 flex justify-center">
      <span className="sr-only">Loading</span>
      <span aria-hidden="true" className="spinner text-[var(--accent)] text-2xl" />
    </div>
  );
}

export function Empty({ children }) {
  return (
    <div className="animate-fade-up rounded-lg border border-dashed border-[var(--border)] py-14 text-center">
      <p className="text-[var(--muted)] text-sm">{children}</p>
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, children }) {
  return (
    <header className="mb-8 flex items-start justify-between gap-4 flex-wrap">
      <div>
        <p className="text-xs tracking-widest uppercase text-[var(--accent)]/70 font-semibold mb-1">{eyebrow}</p>
        <h1 className="text-3xl font-display text-[var(--ink)]">{title}</h1>
        {subtitle && <p className="text-sm text-[var(--muted)] mt-1">{subtitle}</p>}
      </div>
      {children && <div className="flex items-center gap-2 shrink-0">{children}</div>}
    </header>
  );
}

export function Modal({ title, onClose, wide, children }) {
  const [closing, setClosing] = useState(false);
  const boxRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();
  function close() {
    setClosing(true);
    setTimeout(onClose, 180);
  }
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    const box = boxRef.current;
    const prev = document.activeElement;
    const sel = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary';
    (box.querySelector('input,select,textarea') || box).focus();
    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const f = [...box.querySelectorAll(sel)];
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (prev && prev.focus) prev.focus();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30">
      <div
        ref={boxRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`bg-white dark:bg-[#111111] border border-[var(--border)] rounded-lg shadow-xl w-full outline-none ${
          wide ? 'max-w-3xl' : 'max-w-md'
        } max-h-[90vh] flex flex-col ${closing ? 'animate-modal-out' : 'animate-modal-in'}`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] shrink-0">
          <h2 id={titleId} className="font-display text-lg text-[var(--ink)]">{title}</h2>
          <button onClick={close} aria-label="Close" className="btn focus-ring text-[var(--muted)] hover:text-[var(--ink)] text-sm rounded px-1.5 py-0.5">
            ✕
          </button>
        </div>
        <div className="overflow-auto p-5">{typeof children === 'function' ? children(close) : children}</div>
      </div>
    </div>
  );
}

export function Bar({ value, max = 100, color = 'var(--accent)' }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0));
  return (
    <div className="h-2 rounded-full bg-[var(--border)] overflow-hidden">
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}
