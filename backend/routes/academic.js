const express = require('express');
const router = express.Router();
const c = require('../controllers/academicController');
const k = require('../controllers/keyController');
const x = require('../controllers/extrasController');
const d = require('../controllers/demoController');
const t = require('../controllers/adminToolsController');
const { requireAuth, requireRole } = require('../middleware/auth');
const { assignmentUpload } = require('../middleware/upload');

const staff = requireRole('ADMIN', 'TEACHER');

// Mounted in server.js as: app.use('/api', academicRouter)

// ── Subjects ──
router.get('/subjects', requireAuth, c.listSubjects);
router.post('/subjects', requireAuth, staff, c.createSubject);
router.delete('/subjects/:id', requireAuth, requireRole('ADMIN'), c.deleteSubject);

// ── Assignments ──
router.get('/assignments', requireAuth, c.listAssignments);
router.get('/assignments/:id', requireAuth, c.getAssignment);
router.post('/assignments/parse-key', requireAuth, staff, assignmentUpload.single('file'), k.parseKeyFile);
router.post('/assignments', requireAuth, staff, c.createAssignment);
router.patch('/assignments/:id', requireAuth, staff, c.updateAssignment);
router.delete('/assignments/:id', requireAuth, staff, c.deleteAssignment);
router.post('/assignments/:id/recheck', requireAuth, staff, c.recheckAll);

// ── Student side ──
router.post('/assignments/:id/submit', requireAuth, requireRole('STUDENT'), assignmentUpload.single('file'), c.submitAssignment);
router.get('/my-submissions', requireAuth, requireRole('STUDENT'), c.mySubmissions);

// ── Teacher side: auto-check review ──
router.get('/submissions/:id/detail', requireAuth, staff, c.submissionDetail);
router.get('/submissions/:id/text', requireAuth, staff, x.getText);
router.patch('/submissions/:id/text', requireAuth, staff, x.saveText);
router.post('/submissions/:id/auto-check', requireAuth, staff, c.rerunAutoCheck);
router.patch('/submissions/:id/accept-auto', requireAuth, staff, c.acceptAuto);

// ── Teacher tools ──
router.post('/assignments/:id/bulk-submit', requireAuth, staff, assignmentUpload.array('files', 60), x.bulkSubmit);
router.post('/assignments/:id/release', requireAuth, staff, x.releaseMarks);
router.get('/review-queue', requireAuth, staff, x.reviewQueue);
router.post('/submissions/:id/approve', requireAuth, staff, x.approveSubmission);
router.get('/submissions/:id/compare', requireAuth, staff, x.compareSubmission);
router.post('/submissions/:id/recheck-resolve', requireAuth, staff, x.resolveRecheck);
router.post('/my-submissions/:id/recheck', requireAuth, requireRole('STUDENT'), x.requestRecheck);
router.get('/key-templates', requireAuth, staff, x.listTemplates);
router.post('/key-templates', requireAuth, staff, x.createTemplate);
router.delete('/key-templates/:id', requireAuth, staff, x.deleteTemplate);
router.get('/students', requireAuth, staff, x.listStudents);
router.post('/students/import', requireAuth, staff, t.importStudents);
router.post('/users/:id/reset-password', requireAuth, staff, t.resetUserPassword);
router.get('/password-requests', requireAuth, staff, t.passwordRequests);
router.get('/reports/assignment/:id', requireAuth, staff, x.assignmentReport);
router.get('/reports/assignment/:id/excel', requireAuth, staff, t.assignmentExcel);

router.get('/activity', requireAuth, staff, x.recentActivity);
router.get('/audit', requireAuth, staff, t.auditLog);

// ── Demo data ──
router.post('/demo/load', requireAuth, staff, d.loadDemo);
router.post('/demo/reset', requireAuth, staff, d.resetDemo);

// ── Analytics ──
router.get('/stats', requireAuth, staff, c.stats);

module.exports = router;