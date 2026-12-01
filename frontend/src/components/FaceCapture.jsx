import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadFaceApi, readFace } from '../lib/face';
import { ErrorBox, ghostBtn, primaryBtn } from './ui';

const ENROLL_PROMPTS = [
  'Look straight at the camera',
  'Turn your head a little to the left',
  'Turn your head a little to the right',
];
const AUTO_SCAN_SECONDS = 15;

// Camera popup.
// login: scans on its own as soon as the camera is ready (no button press).
// enroll: three scans, one per button press, so the person can turn their head between them.
// onDone(descriptors) may be async; for login it should handle its own errors.
export default function FaceCapture({ mode = 'login', onDone, onClose }) {
  const total = mode === 'enroll' ? ENROLL_PROMPTS.length : 1;
  const videoRef = useRef(null);
  const onDoneRef = useRef(onDone);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [samples, setSamples] = useState([]);
  const [attempt, setAttempt] = useState(0); // bumps to restart the automatic scan

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let stream = null;
    let cancelled = false;
    const video = videoRef.current;

    function stopCamera() {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (video) video.srcObject = null;
    }

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('This browser cannot use the camera. Use a recent Chrome, Edge, Safari or Firefox.');
        }
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        // The popup may have closed while the browser was asking for the camera.
        // Without this, that late stream is never stopped and the camera stays on.
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        video.srcObject = s;
        await video.play();
        await loadFaceApi();
        if (!cancelled) setReady(true);
      } catch (err) {
        if (!cancelled) {
          setError(err.name === 'NotAllowedError' ? 'Camera access was blocked. Allow the camera in the browser and try again.' : err.message);
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, []);

  // Login: keep looking for a face and sign in as soon as one is found.
  useEffect(() => {
    if (mode !== 'login' || !ready) return undefined;
    let stop = false;
    const started = Date.now();
    (async () => {
      setError('');
      setBusy(true);
      let descriptor = null;
      while (!stop && !descriptor && Date.now() - started < AUTO_SCAN_SECONDS * 1000) {
        try {
          descriptor = await readFace(videoRef.current);
          setHint('');
        } catch (err) {
          setHint(err.message);
          await new Promise((r) => setTimeout(r, 600));
        }
      }
      if (stop) return;
      if (!descriptor) {
        setBusy(false);
        setError('No face found. Look at the camera in good light, then press Try again.');
        return;
      }
      try {
        await onDoneRef.current(descriptor);
      } catch (err) {
        if (!stop) {
          setBusy(false);
          setError(err.message);
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [mode, ready, attempt]);

  // Enroll: one sample per button press.
  async function capture() {
    setError('');
    setBusy(true);
    try {
      const descriptor = await readFace(videoRef.current);
      const next = [...samples, descriptor];
      if (next.length < total) {
        setSamples(next);
      } else {
        await onDone(next);
      }
    } catch (err) {
      setError(err.message);
      if (samples.length >= total - 1) setSamples([]); // start the set again after a failed final step
    } finally {
      setBusy(false);
    }
  }

  const step = samples.length;
  const isLogin = mode === 'login';
  const prompt = !ready
    ? ' '
    : isLogin
      ? busy
        ? 'Scanning… look at the camera'
        : 'Look at the camera'
      : ENROLL_PROMPTS[step];

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4">
      <div className="card-surface rounded-2xl p-5 w-full max-w-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-lg text-[var(--ink)]">{mode === 'enroll' ? 'Set up face login' : 'Face sign in'}</h2>
          <button onClick={onClose} className="btn focus-ring text-[var(--muted)] hover:text-[var(--ink)] rounded-md px-2" aria-label="Close">✕</button>
        </div>

        <div className="relative rounded-xl overflow-hidden bg-black aspect-[4/3]">
          <video ref={videoRef} muted playsInline className="w-full h-full object-cover -scale-x-100" />
          {!ready && !error && (
            <div className="absolute inset-0 flex items-center justify-center text-white/80 text-sm gap-2">
              <span className="spinner" /> Starting camera…
            </div>
          )}
        </div>

        <p className="text-sm text-[var(--ink)] mt-3 text-center">{prompt}</p>
        {mode === 'enroll' && (
          <p className="text-xs text-[var(--muted)] text-center mt-1">Sample {Math.min(step + 1, total)} of {total}</p>
        )}
        {isLogin && busy && hint && <p className="text-xs text-[var(--muted)] text-center mt-1">{hint}</p>}

        <div className="mt-3"><ErrorBox message={error} /></div>

        <div className="flex gap-2 mt-4">
          <button onClick={onClose} className={`${ghostBtn} flex-1`}>Cancel</button>
          {isLogin ? (
            !busy && ready && (
              <button onClick={() => setAttempt((a) => a + 1)} className={`${primaryBtn} flex-1`}>Try again</button>
            )
          ) : (
            <button onClick={capture} disabled={!ready || busy} className={`${primaryBtn} flex-1`}>
              {busy && <span className="spinner" />}
              {busy ? 'Scanning…' : 'Capture'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
