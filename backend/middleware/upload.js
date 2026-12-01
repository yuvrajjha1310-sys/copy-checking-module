const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Uploaded files are stored on disk here (only the file name is stored in the DB).
const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads', 'copies');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

// Errors with this flag are returned to the client as a 400 by server.js
function uploadError(message) {
  const e = new Error(message);
  e.isUploadError = true;
  return e;
}

function diskStorage(extMap) {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_ROOT),
    filename: (req, file, cb) => {
      const ext = extMap[file.mimetype] || path.extname(file.originalname).toLowerCase() || '';
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  });
}

// ── Teacher attaches / replaces a scanned copy (PDF or photo) ──
const ALLOWED_COPY_TYPES = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const copyUpload = multer({
  storage: diskStorage(ALLOWED_COPY_TYPES),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (req, file, cb) => {
    if (ALLOWED_COPY_TYPES[file.mimetype]) return cb(null, true);
    cb(uploadError('Only PDF, JPG, PNG or WEBP files are allowed for a copy'));
  },
});

// ── Student submits a TYPED assignment (PDF, DOCX or TXT) ──
const ALLOWED_SUBMIT_TYPES = {
  'application/pdf': '.pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'text/plain': '.txt',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};
const ALLOWED_SUBMIT_EXT = ['.pdf', '.docx', '.txt', '.jpg', '.jpeg', '.png', '.webp'];

const assignmentUpload = multer({
  storage: diskStorage(ALLOWED_SUBMIT_TYPES),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    // some browsers send DOCX/TXT as application/octet-stream, so also accept by extension
    if (ALLOWED_SUBMIT_TYPES[file.mimetype] || ALLOWED_SUBMIT_EXT.includes(ext)) return cb(null, true);
    cb(uploadError('Only PDF, DOCX, TXT, JPG, PNG or WEBP files are allowed'));
  },
});

// ── Bulk-import a class list (CSV / Excel). Kept in memory, never written to disk ──
const ALLOWED_IMPORT_EXT = ['.csv', '.xlsx', '.xls'];
const ALLOWED_IMPORT_MIME = [
  'text/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 20 }, // 5MB per file, up to 20 files
  fileFilter: (req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    const okExt = ALLOWED_IMPORT_EXT.some((ext) => lower.endsWith(ext));
    const okType = ALLOWED_IMPORT_MIME.includes(file.mimetype);
    if (okExt || okType) return cb(null, true);
    cb(uploadError('Only .csv, .xlsx or .xls files are allowed for import'));
  },
});

module.exports = { copyUpload, assignmentUpload, importUpload, UPLOAD_ROOT };
