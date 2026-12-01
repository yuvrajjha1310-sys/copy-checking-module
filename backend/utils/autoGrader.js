// Auto-grader: keyword coverage + similarity to model answer + length + plagiarism check.
// Pure JavaScript, no external API, no cost. Output is a SUGGESTION — the teacher approves.

const STOPWORDS = new Set((
  'a an the and or but if then else of to in on at by for with from as is are was were be been being it its this that these those ' +
  'i you he she we they them his her our your their not no so such than too very can could should would will shall may might do does did ' +
  'have has had which who whom what when where why how also into about over under between there here more most some any all each other'
).split(' '));

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function rawTokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
}

// Meaningful tokens (no stopwords, stemmed) — used for keywords and similarity.
function tokenize(text) {
  return rawTokens(text).filter((w) => w.length > 1 && !STOPWORDS.has(w)).map(stem);
}

function wordCount(text) {
  return rawTokens(text).length;
}

// ── TF-IDF cosine similarity ────────────────────────────────
function buildVectors(docsTokens) {
  const N = docsTokens.length;
  const df = new Map();
  docsTokens.forEach((tokens) => {
    new Set(tokens).forEach((t) => df.set(t, (df.get(t) || 0) + 1));
  });
  return docsTokens.map((tokens) => {
    const tf = new Map();
    tokens.forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    const vec = new Map();
    tf.forEach((count, t) => {
      const idf = Math.log((N + 1) / (df.get(t) + 1)) + 1;
      vec.set(t, (count / tokens.length) * idf);
    });
    return vec;
  });
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  a.forEach((v, k) => {
    na += v * v;
    if (b.has(k)) dot += v * b.get(k);
  });
  b.forEach((v) => { nb += v * v; });
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// ── Plagiarism: overlap of 4-word phrases between two texts ──
function shingles(text, n = 4) {
  const t = rawTokens(text);
  const set = new Set();
  for (let i = 0; i + n <= t.length; i++) set.add(t.slice(i, i + n).join(' '));
  return set;
}

function overlap(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let common = 0;
  aSet.forEach((s) => { if (bSet.has(s)) common++; });
  return common / Math.min(aSet.size, bSet.size);
}

// ── Keywords ────────────────────────────────────────────────
// Accepts: array of strings / {word, weight}, or a string like "subnet, router:2, ip address"
function parseKeywords(input) {
  if (!input) return [];
  let items = input;
  if (typeof input === 'string') items = input.split(/[\n,]+/);
  if (!Array.isArray(items)) return [];
  return items
    .map((it) => {
      if (typeof it === 'string') {
        const [w, wt] = it.split(':');
        return { word: (w || '').trim(), weight: Number(wt) > 0 ? Number(wt) : 1 };
      }
      return { word: String(it.word || '').trim(), weight: Number(it.weight) > 0 ? Number(it.weight) : 1 };
    })
    .filter((k) => k.word);
}

function keywordCoverage(text, keywords) {
  const normText = ` ${tokenize(text).join(' ')} `;
  let total = 0, got = 0;
  const matched = [], missing = [];
  keywords.forEach((k) => {
    total += k.weight;
    const phrase = tokenize(k.word).join(' ');
    if (phrase && normText.includes(` ${phrase} `)) {
      got += k.weight;
      matched.push(k.word);
    } else {
      missing.push(k.word);
    }
  });
  return { score: total ? (got / total) * 100 : 0, matched, missing, hasKeywords: total > 0 };
}

// ── Main entry ──────────────────────────────────────────────
// assignment: { modelAnswer, keywords, minWords, plagiarismThreshold, maxMarks }
// peers: [{ id, extractedText }]  (other students' submissions for the same assignment)
function gradeText({ text, assignment, peers = [] }) {
  const words = wordCount(text);
  const keywords = parseKeywords(assignment.keywords);
  const kw = keywordCoverage(text, keywords);

  // Similarity to model answer
  let similarity = 0;
  const hasModel = !!(assignment.modelAnswer && assignment.modelAnswer.trim());
  if (hasModel) {
    const docs = [tokenize(text), tokenize(assignment.modelAnswer), ...peers.map((p) => tokenize(p.extractedText))];
    const vecs = buildVectors(docs);
    // raw cosine of a good answer is rarely above ~0.8, so scale it a little
    similarity = Math.min(100, cosine(vecs[0], vecs[1]) * 100 * 1.25);
  }

  // Length
  const minWords = assignment.minWords || 50;
  const lengthScore = Math.min(100, (words / minWords) * 100);

  // Plagiarism vs other students
  const mine = shingles(text);
  let plagiarism = 0, plagiarizedWith = null;
  peers.forEach((p) => {
    const o = overlap(mine, shingles(p.extractedText)) * 100;
    if (o > plagiarism) { plagiarism = o; plagiarizedWith = p.id; }
  });

  // Combine whatever criteria exist
  const parts = [];
  if (kw.hasKeywords) parts.push({ score: kw.score, w: 50 });
  if (hasModel) parts.push({ score: similarity, w: 40 });
  parts.push({ score: lengthScore, w: parts.length ? 10 : 20 });
  const wSum = parts.reduce((s, p) => s + p.w, 0);
  const composite = parts.reduce((s, p) => s + p.score * p.w, 0) / wSum;

  const threshold = assignment.plagiarismThreshold || 70;
  const flagged = plagiarism >= threshold;
  let suggested = (composite / 100) * assignment.maxMarks;
  if (flagged) suggested *= 0.5;
  suggested = Math.max(0, Math.min(assignment.maxMarks, Math.round(suggested)));

  const lines = [];
  if (kw.hasKeywords) {
    lines.push(`Covered ${kw.matched.length} of ${keywords.length} key concepts.`);
    if (kw.missing.length) lines.push(`Missing: ${kw.missing.join(', ')}.`);
  }
  if (hasModel) lines.push(`Content is ${Math.round(similarity)}% close to the model answer.`);
  if (words < minWords) lines.push(`Answer is short (${words} words; expected at least ${minWords}).`);
  if (flagged) lines.push(`Possible copying: ${Math.round(plagiarism)}% phrase overlap with another submission. Marks reduced; teacher review needed.`);
  if (!kw.hasKeywords && !hasModel) lines.push('No model answer or keywords were set, so only length was checked. Please mark manually.');

  return {
    keywordScore: round1(kw.score),
    similarity: round1(similarity),
    plagiarism: round1(plagiarism),
    plagiarizedWith,
    wordCount: words,
    suggestedMarks: suggested,
    matchedKeywords: kw.matched,
    missingKeywords: kw.missing,
    feedback: lines.join(' '),
    hasCriteria: kw.hasKeywords || hasModel,
  };
}

function round1(n) { return Math.round(n * 10) / 10; }

module.exports = { gradeText, parseKeywords };
