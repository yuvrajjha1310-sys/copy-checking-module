// Finds passages two submissions share, so a teacher can see the copying side by side.
const N = 5; // a run of 5 identical words counts as a match

function tokens(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text || ''))) {
    out.push({ end: m.index + m[0].length, norm: m[0].toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') });
  }
  return out;
}

function keyAt(toks, i) {
  const parts = [];
  for (let j = i; j < i + N; j++) {
    if (!toks[j].norm) return null;
    parts.push(toks[j].norm);
  }
  return parts.join(' ');
}

function flagsAgainst(a, b) {
  const set = new Set();
  for (let i = 0; i + N <= b.length; i++) {
    const k = keyAt(b, i);
    if (k) set.add(k);
  }
  const flags = new Array(a.length).fill(false);
  for (let i = 0; i + N <= a.length; i++) {
    const k = keyAt(a, i);
    if (k && set.has(k)) for (let j = i; j < i + N; j++) flags[j] = true;
  }
  return flags;
}

function segments(text, toks, flags) {
  const out = [];
  let cur = null;
  for (let i = 0; i < toks.length; i++) {
    const piece = text.slice(i === 0 ? 0 : toks[i - 1].end, toks[i].end);
    if (cur && cur.m === flags[i]) cur.t += piece;
    else {
      cur = { t: piece, m: flags[i] };
      out.push(cur);
    }
  }
  return out;
}

function compareTexts(textA, textB) {
  const a = tokens(textA);
  const b = tokens(textB);
  const fa = flagsAgainst(a, b);
  const fb = flagsAgainst(b, a);
  const pct = (f) => (f.length ? Math.round((f.filter(Boolean).length / f.length) * 100) : 0);
  return {
    a: { segments: segments(textA, a, fa), percent: pct(fa) },
    b: { segments: segments(textB, b, fb), percent: pct(fb) },
  };
}

module.exports = { compareTexts };
