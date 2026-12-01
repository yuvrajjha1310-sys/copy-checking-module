import { useState } from 'react';
import { createPortal } from 'react-dom';
import { api, fmtDate } from '../lib/api';
import FaceCapture from './FaceCapture';
import { ErrorBox, Label, ghostBtn, inputCls, primaryBtn } from './ui';

// Header button + popup where a signed-in user can turn face login on or off.
export default function FaceLoginSettings() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null); // { enrolled, enrolledAt }
  const [consent, setConsent] = useState(false);
  const [password, setPassword] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function openPanel() {
    setOpen(true);
    setError('');
    setPassword('');
    setConsent(false);
    try {
      setStatus(await api('/auth/face'));
    } catch (err) {
      setError(err.message);
    }
  }

  async function enroll(descriptors) {
    const data = await api('/auth/face/enroll', { method: 'POST', body: { password, descriptors } });
    setStatus(data);
    setScanning(false);
    setPassword('');
  }

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/face', { method: 'DELETE' });
      setStatus({ enrolled: false, enrolledAt: null });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button onClick={openPanel} className="btn focus-ring text-xs text-[var(--muted)] hover:text-[var(--ink)] rounded-full px-2 py-1">
        Face login
      </button>

      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="card-surface rounded-2xl p-5 w-full max-w-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg text-[var(--ink)]">Face login</h2>
              <button onClick={() => setOpen(false)} className="btn focus-ring text-[var(--muted)] hover:text-[var(--ink)] rounded-md px-2" aria-label="Close">✕</button>
            </div>

            {!status ? (
              <div className="py-6 flex justify-center"><span className="spinner text-[var(--accent)]" /></div>
            ) : status.enrolled ? (
              <div className="space-y-3">
                <p className="text-sm text-[var(--ink)]">Face login is <strong>on</strong> for your account.</p>
                <p className="text-xs text-[var(--muted)]">Turned on {fmtDate(status.enrolledAt)}. Your password still works.</p>
                <ErrorBox message={error} />
                <button onClick={remove} disabled={busy} className={`${ghostBtn} w-full`}>
                  {busy ? 'Removing…' : 'Turn off and delete my face data'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[var(--ink)]">Sign in with your face instead of typing your password. This is optional.</p>
                <ul className="text-xs text-[var(--muted)] list-disc pl-4 space-y-1">
                  <li>No photo is saved. Only a set of numbers made from your face is stored.</li>
                  <li>You can turn it off at any time and the data is deleted.</li>
                  <li>It is a convenience, not extra security. Your password always works.</li>
                </ul>
                <label className="flex items-start gap-2 text-xs text-[var(--ink)]">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
                  I agree to store my face data for signing in.
                </label>
                <div>
                  <Label>Your password</Label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
                </div>
                <ErrorBox message={error} />
                <button
                  onClick={() => { setError(''); setScanning(true); }}
                  disabled={!consent || !password}
                  className={`${primaryBtn} w-full`}
                >
                  Start face setup
                </button>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {scanning && (
        <FaceCapture
          mode="enroll"
          onClose={() => setScanning(false)}
          onDone={async (descriptors) => {
            try {
              await enroll(descriptors);
            } catch (err) {
              // wrong password etc: close the camera and show the message in the settings popup
              setScanning(false);
              setError(err.message);
            }
          }}
        />
      )}
    </>
  );
}
