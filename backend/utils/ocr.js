const fs = require('fs');

const PROMPT =
  'Transcribe all the text in this document exactly as written, including handwriting. ' +
  'Keep question numbers such as Q1, Q2 or 1., 2. at the start of their own lines. ' +
  'Do not summarise, correct or add anything. Output only the transcribed text.';

// Reads handwriting (or a scanned PDF / photo) with Gemini. Throws a clear message on failure.
async function ocrFile(filePath, mime) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set, so handwriting cannot be read');
  if (fs.statSync(filePath).size > 15 * 1024 * 1024) {
    throw new Error('File is too large for handwriting reading (max 15MB)');
  }
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: fs.readFileSync(filePath).toString('base64') } }] }],
      generationConfig: { temperature: 0 },
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Gemini returned ${res.status}: ${t.slice(0, 200)}`);
  }
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
}

module.exports = { ocrFile };
