import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ErrorBox, Label, inputCls, primaryBtn, ghostBtn } from './ui';

// Used in two places:
//  - forced: full screen, shown right after signing in with a temporary password
//  - not forced: inside a small window, opened from the "Password" button at the top
export default function ChangePassword({ forced = false, onDone, onCancel }) {
  const { user, changePassword, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (next.length < 8) return setError('The new password must be at least 8 characters.');
    if (next !== again) return setError('The two new passwords do not match.');
    setBusy(true);
    try {
      await changePassword(current, next);
      setDone(true);
      if (onDone) onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const form = done ? (
    <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">Your password has been changed.</p>
  ) : (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <Label>{forced ? 'Temporary password (the one you were given)' : 'Current password'}</Label>
        <input type="password" className={inputCls} value={current} required autoComplete="current-password" onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <div>
        <Label>New password</Label>
        <input type="password" className={inputCls} value={next} required minLength={8} autoComplete="new-password" onChange={(e) => setNext(e.target.value)} />
        <p className="text-xs text-[var(--muted)] mt-1">At least 8 characters.</p>
      </div>
      <div>
        <Label>Type the new password again</Label>
        <input type="password" className={inputCls} value={again} required autoComplete="new-password" onChange={(e) => setAgain(e.target.value)} />
      </div>
      <ErrorBox message={error} />
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={busy} className={primaryBtn}>
          {busy && <span className="spinner" />}
          {busy ? 'Saving…' : 'Change password'}
        </button>
        {!forced && onCancel && (
          <button type="button" onClick={onCancel} className={ghostBtn}>Cancel</button>
        )}
        {forced && (
          <button type="button" onClick={logout} className={ghostBtn}>Sign out</button>
        )}
      </div>
    </form>
  );

  if (!forced) return form;

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div className="w-full max-w-sm card-surface rounded-2xl p-6 animate-card-in">
        <p className="text-xs tracking-widest uppercase text-[var(--accent)]/70 font-semibold mb-1">One more step</p>
        <h1 className="font-display text-2xl text-[var(--ink)] mb-2">Choose your own password</h1>
        <p className="text-sm text-[var(--muted)] mb-5">
          {user?.name ? `${user.name}, you` : 'You'} signed in with a temporary password. Choose a new one that only you know before you continue.
        </p>
        {form}
      </div>
    </div>
  );
}