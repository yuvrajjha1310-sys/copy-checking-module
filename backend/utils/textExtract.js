const fs = require('fs');
const path = require('path');
const { ocrFile } = require('./ocr');

const IMAGE_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// Pulls plain text out of a student's typed submission (PDF, DOCX or TXT).
// Returns '' if the file has no readable text (e.g. a scanned PDF).
async function pdfjsText(filePath) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(fs.readFileSync(filePath)),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  }).promise;
  let out = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    out += tc.items.map((i) => i.str + (i.hasEOL ? '\n' : ' ')).join('') + '\n';
  }
  return out;
}

async function extractText(filePath, mimetype = '', originalname = '') {
  const ext = path.extname(originalname || filePath).toLowerCase();
  let text = '';

  if (mimetype === 'application/pdf' || ext === '.pdf') {
    // 1) pdf-parse (fast). Import the inner file: the package's index.js tries to read a demo PDF on load.
    try {
      const pdfParse = require('pdf-parse/lib/pdf-parse.js');
      const data = await pdfParse(fs.readFileSync(filePath));
      text = data.text || '';
    } catch (err) {
      console.error('pdf-parse failed, trying pdfjs-dist:', err.message);
    }
    // 2) pdfjs-dist (newer reader) for PDFs the old one cannot open, e.g. "bad XRef entry".
    if (!text.trim()) text = await pdfjsText(filePath);
    // 3) Scanned or handwritten PDF: no typed text, so read it with AI.
    if (text.trim().length < 30) {
      try {
        text = await ocrFile(filePath, 'application/pdf');
      } catch (err) {
        console.error('Handwriting reading failed:', err.message);
      }
    }
  } else if (
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    const mammoth = require('mammoth');
    const result = await mammoth.extractRawText({ path: filePath });
    text = result.value || '';
  } else if (IMAGE_MIME[ext] || mimetype.startsWith('image/')) {
    // Photo of a handwritten copy
    try {
      text = await ocrFile(filePath, IMAGE_MIME[ext] || mimetype);
    } catch (err) {
      console.error('Handwriting reading failed:', err.message);
    }
  } else if (mimetype === 'text/plain' || ext === '.txt') {
    text = fs.readFileSync(filePath, 'utf8');
  }

  return text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { extractText };
