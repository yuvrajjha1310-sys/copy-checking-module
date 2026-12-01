import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import FaceCapture from '../components/FaceCapture';
import { api } from '../lib/api';

export default function Login() {
  const { login, signup, faceLogin } = useAuth();
  const [scanning, setScanning] = useState(false);
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('STUDENT');
  const [rollNo, setRollNo] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState('');
  const shakeTimeout = useRef(null);

  useEffect(() => () => clearTimeout(shakeTimeout.current), []);

  function triggerShake() {
    setShake(false);
    // force a reflow so re-adding the class restarts the animation
    requestAnimationFrame(() => setShake(true));
    clearTimeout(shakeTimeout.current);
    shakeTimeout.current = setTimeout(() => setShake(false), 450);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await signup(name, email, password, { role, rollNo });
      }
    } catch (err) {
      setError(err.message);
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const r = await api('/auth/forgot', { method: 'POST', body: { email } });
      setSent(r.message);
    } catch (err) {
      setError(err.message);
      triggerShake();
    } finally {
      setSubmitting(false);
    }
  }

  function closeForgot() {
    setForgot(false);
    setSent('');
    setError('');
  }

  function startFace() {
    if (!email.trim()) {
      setError('Enter your email first, then use face sign in.');
      triggerShake();
      return;
    }
    setError('');
    setScanning(true);
  }

  function switchMode() {
    setError('');
    setMode((m) => (m === 'login' ? 'signup' : 'login'));
  }

  if (forgot) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6">
        <div className={`w-full max-w-sm card-surface rounded-2xl p-6 animate-card-in ${shake ? 'animate-shake' : ''}`}>
          <p className="text-xs tracking-widest uppercase text-[var(--accent)]/70 font-semibold mb-1">Copy &amp; Assignment Checking</p>
          <h1 className="font-display text-2xl text-[var(--ink)] mb-2">Forgot your password?</h1>
          <p className="text-sm text-[var(--muted)] mb-5">Enter your email. Your teacher is told and will give you a temporary password. You will choose a new one when you sign in.</p>
          {sent ? (
            <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-md px-3 py-2">{sent}</p>
          ) : (
            <form onSubmit={handleForgot} className="space-y-3">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-medium text-[var(--muted)] mb-1">Email</label>
                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  required
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none"
                />
              </div>
              {error && (
                <p role="alert" className="animate-toast-in text-sm text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md px-3 py-2">{error}</p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary focus-ring w-full rounded-md bg-[var(--accent)] text-white text-sm font-medium px-4 py-2 hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {submitting && <span className="spinner" />}
                {submitting ? 'Please wait…' : 'Ask for a new password'}
              </button>
            </form>
          )}
          <button onClick={closeForgot} className="btn focus-ring mt-4 text-xs text-[var(--muted)] hover:text-[var(--ink)] w-full text-center rounded-md py-1">
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-6">
      <div
        className={`w-full max-w-sm card-surface rounded-2xl p-6 animate-card-in ${shake ? 'animate-shake' : ''}`}
      >
        <p className="text-xs tracking-widest uppercase text-[var(--accent)]/70 font-semibold mb-1">
          Copy &amp; Assignment Checking
        </p>
        <h1 key={mode} className="font-display text-2xl text-[var(--ink)] mb-6 animate-form-swap">
          {mode === 'login' ? 'Sign in' : 'Create an account'}
        </h1>

        <form key={mode} onSubmit={handleSubmit} className="space-y-3 animate-form-swap">
          {mode === 'signup' && (
            <div className="animate-field-in">
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">Name</label>
              <input
                type="text"
                value={name}
                required
                onChange={(e) => setName(e.target.value)}
                className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none"
              />
            </div>
          )}
          {mode === 'signup' && (
            <div className="animate-field-in">
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">I am a</label>
              <div className="grid grid-cols-2 gap-2">
                {['STUDENT', 'TEACHER'].map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setRole(r)}
                    className={`btn focus-ring rounded-md border text-sm py-2 ${
                      role === r
                        ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10'
                        : 'border-[var(--border)] text-[var(--muted)]'
                    }`}
                  >
                    {r === 'STUDENT' ? 'Student' : 'Teacher'}
                  </button>
                ))}
              </div>
            </div>
          )}
          {mode === 'signup' && role === 'STUDENT' && (
            <div className="animate-field-in">
              <label className="block text-xs font-medium text-[var(--muted)] mb-1">Roll number</label>
              <input
                type="text"
                value={rollNo}
                required
                onChange={(e) => setRollNo(e.target.value)}
                className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1">Email</label>
            <input
              type="email"
              value={email}
              required
              onChange={(e) => setEmail(e.target.value)}
              className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--muted)] mb-1">Password</label>
            <input
              type="password"
              value={password}
              required
              minLength={mode === 'signup' ? 8 : undefined}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field focus-ring w-full rounded-md border border-[var(--border)] bg-transparent text-[var(--ink)] px-3 py-2 text-sm focus:outline-none"
            />
            {mode === 'signup' && (
              <p className="text-xs text-[var(--muted)] mt-1 animate-field-in">At least 8 characters.</p>
            )}
          </div>

          {error && (
            <p className="animate-toast-in text-sm text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/30 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary focus-ring w-full rounded-md bg-[var(--accent)] text-white text-sm font-medium px-4 py-2 hover:opacity-90 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {submitting && <span className="spinner" />}
            {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        {mode === 'login' && (
          <button
            type="button"
            onClick={startFace}
            className="btn focus-ring mt-3 w-full rounded-md border border-[var(--border)] text-sm font-medium px-4 py-2 text-[var(--ink)] hover:border-[var(--accent)]"
          >
            Sign in with face
          </button>
        )}

        {mode === 'login' && (
          <button
            type="button"
            onClick={() => { setError(''); setForgot(true); }}
            className="btn focus-ring mt-3 text-xs text-[var(--muted)] hover:text-[var(--ink)] w-full text-center rounded-md py-1"
          >
            Forgot password?
          </button>
        )}

        <button
          onClick={switchMode}
          className="btn focus-ring mt-4 text-xs text-[var(--muted)] hover:text-[var(--ink)] w-full text-center rounded-md py-1"
        >
          {mode === 'login' ? "Don't have an account? Create one" : 'Already have an account? Sign in'}
        </button>
      </div>
      {scanning && (
        <FaceCapture
          mode="login"
          onClose={() => setScanning(false)}
          onDone={async (descriptor) => {
            try {
              await faceLogin(email, descriptor);
            } catch (err) {
              setScanning(false);
              setError(err.message);
              triggerShake();
            }
          }}
        />
      )}
    </div>
  );
}