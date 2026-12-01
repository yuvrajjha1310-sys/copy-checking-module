const fs = require('fs');
const { parseKey } = require('../utils/keyParser');
const { extractText } = require('../utils/textExtract');

// POST /api/assignments/parse-key
// multipart with field "file" (PDF, DOCX or TXT)  OR  JSON { text }
// Returns { questions, usedAI } for the teacher to review. Nothing is saved here.
exports.parseKeyFile = async (req, res) => {
  const filePath = req.file ? req.file.path : null;
  try {
    let text = '';
    if (req.file) {
      try {
        text = await extractText(req.file.path, req.file.mimetype, req.file.originalname);
      } catch (err) {
        console.error('Key extraction failed:', err.message);
      }
    } else if (req.body && req.body.text) {
      text = String(req.body.text);
    }
    if (!text.trim()) {
      return res.status(400).json({ error: 'No readable text found. Upload a PDF, DOCX or TXT, or paste the text.' });
    }
    const out = await parseKey(text);
    if (!out.questions.length) {
      return res.status(422).json({
        error: 'No questions found. Start each question with Q1., Q2. and so on, or add a free Gemini key so the AI can read any layout.',
      });
    }
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to read the answer key' });
  } finally {
    if (filePath) fs.unlink(filePath, () => {}); // temporary file, not kept
  }
};
