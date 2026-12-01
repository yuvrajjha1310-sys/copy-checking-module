const express = require('express');
const { PrismaClient } = require('@prisma/client');
const router = express.Router();
const {
  getSubmissions,
  getSubmissionById,
  createSubmission,
  assignChecker,
  checkSubmission,
  editSubmission,
  returnSubmission,
  deleteSubmission,
  uploadCopy,
  downloadCopy,
  deleteCopy,
  importSubmissions,
  exportSubmissions,
} = require('../controllers/submissionsController');
const { logActivityOn } = require('../controllers/academicController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { copyUpload, importUpload } = require('../middleware/upload');

const prisma = new PrismaClient();
const staff = requireRole('ADMIN', 'TEACHER');

// Staff can open any copy; a student can only open their own.
async function copyAccess(req, res, next) {
  if (req.user.role !== 'STUDENT') return next();
  const s = await prisma.submission.findUnique({
    where: { id: Number(req.params.id) },
    select: { studentId: true },
  });
  if (!s || s.studentId !== req.user.id) {
    return res.status(403).json({ error: 'You do not have permission to view this copy' });
  }
  next();
}

// Mount in the main app as: app.use('/api/submissions', submissionsRouter);

// Fixed-path routes must come before '/:id' so "export" isn't parsed as an id.
router.get('/export', requireAuth, staff, exportSubmissions);
router.post('/import', requireAuth, staff, importUpload.array('files', 20), importSubmissions);

// The full board is for staff only. Students use /api/my-submissions instead.
router.get('/', requireAuth, staff, getSubmissions);
router.get('/:id', requireAuth, staff, getSubmissionById);
router.get('/:id/copy', requireAuth, copyAccess, downloadCopy);

// Writes: staff only, and each one is written to the activity timeline.
router.post('/', requireAuth, staff, createSubmission);
router.patch('/:id/assign', requireAuth, staff, logActivityOn('Picked up for checking'), assignChecker);
router.patch('/:id/check', requireAuth, staff, logActivityOn('Marks and remarks entered'), checkSubmission);
router.patch('/:id/return', requireAuth, staff, logActivityOn('Returned to student'), returnSubmission);
router.patch('/:id', requireAuth, staff, logActivityOn('Details edited'), editSubmission);
router.post('/:id/copy', requireAuth, staff, copyUpload.single('file'), logActivityOn('Copy attached'), uploadCopy);
router.delete('/:id/copy', requireAuth, staff, logActivityOn('Copy removed'), deleteCopy);
router.delete('/:id', requireAuth, staff, deleteSubmission);

module.exports = router;
