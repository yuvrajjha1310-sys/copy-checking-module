const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const { extractText } = require('../utils/textExtract');
const { compareTexts } = require('../utils/compare');
const { runAutoCheck, autoFinalize, logActivity, removeFile, UPLOAD_ROOT } = require('./academicController').internals;

const prisma = new PrismaClient();
const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const tempPassword = () => crypto.randomBytes(6).toString('base64url'); // 8 characters

// ───────────────────────── Bulk upload ─────────────────────────
// The teacher picks many files at once. Each file name must contain the student's
// roll number (or the first part of their email), e.g. "048102024_networking.pdf".
function matchStudent(stem, students) {
  const has = (key) => {
    const k = String(key || '').toLowerCase().trim();
    if (k.length < 2) return false;
    const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(stem);
  };
  let best = null;
  let bestLen = 0;
  for (const s of students) {
    for (const key of [s.rollNo, (s.email || '').split('@')[0]]) {
      if (has(key) && String(key).length > bestLen) {
        best = s;
        bestLen = String(key).length;
      }
    }
  }
  return best;
}

async function processOne({ assignment, student, file, byName }) {
  let text = '';
  try {
    text = await extractText(file.path, file.mimetype, file.originalname);
  } catch (err) {
    console.error('Text extraction failed:', err.message);
  }
  const fileData = {
    copyFileName: file.originalname,
    copyFilePath: path.basename(file.path),
    copyFileType: file.mimetype,
    copyUploadedAt: new Date(),
    extractedText: text || null,
  };
  const existing = await prisma.submission.findFirst({ where: { assignmentId: assignment.id, studentId: student.id } });
  let submission;
  if (existing) {
    if (existing.copyFilePath) removeFile(path.join(UPLOAD_ROOT, existing.copyFilePath));
    submission = await prisma.submission.update({
      where: { id: existing.id },
      data: {
        ...fileData,
        submittedAt: new Date(),
        status: 'PENDING',
        marksObtained: null,
        remarks: null,
        checkerName: null,
        checkerId: null,
        checkedAt: null,
        recheckNote: null,
        recheckRequestedAt: null,
        recheckStatus: null,
      },
    });
  } else {
    submission = await prisma.submission.create({
      data: {
        studentName: student.name,
        studentRoll: student.rollNo || '-',
        subject: assignment.subject.name,
        assignmentTitle: assignment.title,
        maxMarks: assignment.maxMarks,
        assignmentId: assignment.id,
        studentId: student.id,
        ...fileData,
      },
    });
  }
  await logActivity(submission.id, 'Uploaded by teacher (bulk upload)', byName);

  const out = await runAutoCheck(submission, assignment);
  if (!out.readable) {
    await logActivity(submission.id, 'Auto-check skipped: no readable text found. Manual checking needed.', 'System');
    return { outcome: 'unreadable', note: 'No readable text. Needs manual marking.' };
  }
  if (!out.hasCriteria) {
    await logActivity(submission.id, 'Auto-check skipped: no answer key, model answer or keywords set.', 'System');
    return { outcome: 'nokey', note: 'No answer key set for this assignment.' };
  }
  const fin = await autoFinalize(submission, assignment, out);
  if (!fin.final) {
    await logActivity(submission.id, `Auto-checked, suggested ${out.result.suggestedMarks}/${assignment.maxMarks} (needs teacher review)`, 'System');
    return { outcome: 'review', note: 'Needs teacher review' };
  }
  await logActivity(
    submission.id,
    `Auto-marked: ${fin.marks}/${assignment.maxMarks}. ${fin.held ? 'Held until the teacher releases marks.' : 'Returned to student.'}`,
    'System'
  );
  return { outcome: fin.held ? 'held' : 'marked', marks: fin.marks };
}

// POST /api/assignments/:id/bulk-submit   (multipart, field "files")
exports.bulkSubmit = async (req, res) => {
  const files = req.files || [];
  const cleanup = () => files.forEach((f) => removeFile(f.path));
  try {
    const id = toId(req.params.id);
    if (!id) {
      cleanup();
      return res.status(400).json({ error: 'Invalid assignment id' });
    }
    if (!files.length) return res.status(400).json({ error: 'Please choose at least one file' });
    const assignment = await prisma.assignment.findUnique({ where: { id }, include: { subject: true } });
    if (!assignment) {
      cleanup();
      return res.status(404).json({ error: 'Assignment not found' });
    }
    const students = await prisma.user.findMany({ where: { role: 'STUDENT' }, select: { id: true, name: true, email: true, rollNo: true } });

    const results = [];
    for (const f of files) {
      const stem = path.basename(f.originalname, path.extname(f.originalname)).toLowerCase();
      const student = matchStudent(stem, students);
      if (!student) {
        removeFile(f.path);
        results.push({ file: f.originalname, outcome: 'unmatched', note: 'No student roll number or email name found in the file name' });
        continue;
      }
      try {
        const r = await processOne({ assignment, student, file: f, byName: req.user.name });
        results.push({ file: f.originalname, student: `${student.name} (${student.rollNo})`, ...r });
      } catch (err) {
        console.error('Bulk item failed:', err);
        removeFile(f.path);
        results.push({ file: f.originalname, student: student.name, outcome: 'failed', note: 'Something went wrong with this file' });
      }
    }
    res.json({ results });
  } catch (err) {
    cleanup();
    console.error(err);
    res.status(500).json({ error: 'Bulk upload failed' });
  }
};

// ───────────────────────── Review queue ─────────────────────────
// GET /api/review-queue  -> work that needs a teacher's eyes
exports.reviewQueue = async (req, res) => {
  try {
    const rows = await prisma.submission.findMany({
      where: { OR: [{ status: 'AUTO_CHECKED' }, { status: 'PENDING' }, { recheckStatus: 'REQUESTED' }] },
      include: {
        autoResult: { select: { plagiarism: true, plagiarizedWith: true, needsReview: true, suggestedMarks: true, aiUsed: true, feedback: true } },
        assignment: { select: { plagiarismThreshold: true, holdMarks: true } },
      },
      orderBy: { submittedAt: 'asc' },
      take: 300,
    });
    const items = rows.map((s) => {
      const a = s.autoResult;
      const reasons = [];
      if (s.recheckStatus === 'REQUESTED') reasons.push('Re-check requested');
      if (a && a.plagiarism >= (s.assignment?.plagiarismThreshold || 70)) reasons.push(`Possible copying (${Math.round(a.plagiarism)}% match)`);
      if (a && a.feedback && a.feedback.includes('AI marked without an answer key')) reasons.push('No answer key: AI marked on its own, please confirm');
      else if (a && a.needsReview) reasons.push('Some answers were unclear to the checker');
      if (!a) reasons.push(s.extractedText && s.extractedText.trim() ? 'No answer key set, needs manual marking' : 'File could not be read, needs manual marking');
      return {
        id: s.id,
        studentName: s.studentName,
        studentRoll: s.studentRoll,
        assignmentTitle: s.assignmentTitle,
        subject: s.subject,
        submittedAt: s.submittedAt,
        status: s.status,
        maxMarks: s.maxMarks,
        marksObtained: s.marksObtained,
        suggestedMarks: a ? a.suggestedMarks : null,
        aiUsed: a ? a.aiUsed : false,
        feedback: a ? a.feedback : null,
        plagiarizedWith: a && a.plagiarism >= (s.assignment?.plagiarismThreshold || 70) ? a.plagiarizedWith : null,
        recheckNote: s.recheckStatus === 'REQUESTED' ? s.recheckNote : null,
        recheck: s.recheckStatus === 'REQUESTED',
        reasons,
      };
    });
    items.sort((x, y) => Number(y.recheck) - Number(x.recheck));
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load the review queue' });
  }
};

// POST /api/submissions/:id/approve   body: { marks?, remarks? }
exports.approveSubmission = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const s = id && (await prisma.submission.findUnique({ where: { id }, include: { autoResult: true, assignment: true } }));
    if (!s) return res.status(404).json({ error: 'Submission not found' });

    let marks = req.body.marks !== undefined && req.body.marks !== '' ? Number(req.body.marks) : s.autoResult?.suggestedMarks;
    if (marks === undefined || marks === null) return res.status(400).json({ error: 'Please enter the marks' });
    if (!Number.isInteger(marks) || marks < 0 || marks > s.maxMarks) {
      return res.status(400).json({ error: `Marks must be a whole number from 0 to ${s.maxMarks}` });
    }
    const held = !!s.assignment?.holdMarks;
    const status = held ? 'CHECKED' : 'RETURNED';
    await prisma.submission.update({
      where: { id },
      data: {
        marksObtained: marks,
        remarks: req.body.remarks ? String(req.body.remarks) : s.autoResult?.feedback || s.remarks || null,
        status,
        checkerId: req.user.id,
        checkerName: req.user.name,
        checkedAt: new Date(),
      },
    });
    await logActivity(id, `Marks ${marks}/${s.maxMarks} confirmed from the review queue${held ? ' (held until release)' : ''}`, req.user.name);
    res.json({ ok: true, status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save marks' });
  }
};

// ───────────────────────── Side-by-side copy check ─────────────────────────
// GET /api/submissions/:id/compare?with=otherId
exports.compareSubmission = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const a = id && (await prisma.submission.findUnique({ where: { id }, include: { autoResult: true } }));
    if (!a) return res.status(404).json({ error: 'Submission not found' });
    const otherId = toId(req.query.with) || a.autoResult?.plagiarizedWith;
    const b = otherId && (await prisma.submission.findUnique({ where: { id: otherId } }));
    if (!b) return res.status(404).json({ error: 'No similar submission found to compare with' });
    if (!a.extractedText || !b.extractedText) return res.status(400).json({ error: 'One of the files has no readable text' });
    const cmp = compareTexts(a.extractedText, b.extractedText);
    res.json({
      a: { id: a.id, name: a.studentName, roll: a.studentRoll, ...cmp.a },
      b: { id: b.id, name: b.studentName, roll: b.studentRoll, ...cmp.b },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to compare' });
  }
};

// ───────────────────────── Re-check requests ─────────────────────────
// POST /api/my-submissions/:id/recheck   body: { note }   (student)
exports.requestRecheck = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const note = String(req.body.note || '').trim();
    if (note.length < 3) return res.status(400).json({ error: 'Please say briefly what you want checked' });
    if (note.length > 500) return res.status(400).json({ error: 'Please keep your note under 500 characters' });
    const s = id && (await prisma.submission.findUnique({ where: { id } }));
    if (!s || s.studentId !== req.user.id) return res.status(404).json({ error: 'Submission not found' });
    if (s.status !== 'RETURNED') return res.status(400).json({ error: 'You can ask for a re-check once your marks are shown' });
    if (s.recheckStatus === 'REQUESTED') return res.status(409).json({ error: 'You already asked for a re-check' });
    await prisma.submission.update({
      where: { id },
      data: { recheckNote: note, recheckRequestedAt: new Date(), recheckStatus: 'REQUESTED' },
    });
    await logActivity(id, `Re-check requested: ${note}`, req.user.name);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send your request' });
  }
};

// POST /api/submissions/:id/recheck-resolve   body: { action: 'keep' | 'set' | 'rerun', marks? }
exports.resolveRecheck = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const s = id && (await prisma.submission.findUnique({ where: { id }, include: { assignment: { include: { subject: true } } } }));
    if (!s) return res.status(404).json({ error: 'Submission not found' });
    if (s.recheckStatus !== 'REQUESTED') return res.status(400).json({ error: 'There is no open re-check request' });

    const action = req.body.action;
    const data = { recheckStatus: 'RESOLVED' };
    let log = 'Re-check done: marks kept';
    if (action === 'set') {
      const marks = Number(req.body.marks);
      if (!Number.isInteger(marks) || marks < 0 || marks > s.maxMarks) {
        return res.status(400).json({ error: `Marks must be a whole number from 0 to ${s.maxMarks}` });
      }
      data.marksObtained = marks;
      log = `Re-check done: marks changed to ${marks}/${s.maxMarks}`;
    } else if (action === 'rerun') {
      const out = await runAutoCheck(s, s.assignment);
      if (!out.readable || !out.hasCriteria) return res.status(400).json({ error: 'The auto-check could not be run again for this work' });
      data.marksObtained = Math.max(0, Math.min(s.maxMarks, Math.round(out.result.suggestedMarks)));
      data.remarks = out.result.feedback || s.remarks;
      log = `Re-check done: checked again, marks ${data.marksObtained}/${s.maxMarks}`;
    } else if (action !== 'keep') {
      return res.status(400).json({ error: 'Unknown action' });
    }
    await prisma.submission.update({ where: { id }, data });
    await logActivity(id, log, req.user.name);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to close the re-check' });
  }
};

// ───────────────────────── Reusable answer keys ─────────────────────────
exports.listTemplates = async (req, res) => {
  const rows = await prisma.keyTemplate.findMany({ orderBy: { createdAt: 'desc' } }).catch(() => null);
  if (!rows) return res.status(500).json({ error: 'Failed to load saved keys' });
  res.json(rows);
};

exports.createTemplate = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const qs = req.body.questions;
    if (!name) return res.status(400).json({ error: 'Please give the saved key a name' });
    if (!Array.isArray(qs) || !qs.length || qs.length > 60) return res.status(400).json({ error: 'Add at least one question first' });
    const questions = qs.map((q) => ({
      text: String(q.text || '').trim(),
      marks: Number(q.marks) || 0,
      correctAnswer: String(q.correctAnswer || ''),
      checklist: Array.isArray(q.checklist) ? q.checklist.join('\n') : String(q.checklist || ''),
    }));
    if (questions.some((q) => !q.text)) return res.status(400).json({ error: 'Every question needs its text' });
    const row = await prisma.keyTemplate.create({ data: { name, questions, createdById: req.user.id } });
    res.status(201).json(row);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save the key' });
  }
};

exports.deleteTemplate = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const row = id && (await prisma.keyTemplate.findUnique({ where: { id } }));
    if (!row) return res.status(404).json({ error: 'Saved key not found' });
    if (row.createdById !== req.user.id && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the person who saved it can delete it' });
    }
    await prisma.keyTemplate.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete' });
  }
};

// ───────────────────────── Class setup ─────────────────────────
exports.listStudents = async (req, res) => {
  try {
    const rows = await prisma.user.findMany({
      where: { role: 'STUDENT' },
      select: { id: true, name: true, email: true, rollNo: true, section: true, createdAt: true },
      orderBy: [{ section: 'asc' }, { rollNo: 'asc' }],
    });
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load students' });
  }
};

// POST /api/students/import   body: { rows: [{ name, email, rollNo, section? }] }
exports.importStudents = async (req, res) => {
  try {
    const rows = req.body.rows;
    if (!Array.isArray(rows) || !rows.length) return res.status(400).json({ error: 'No students found in the file' });
    if (rows.length > 500) return res.status(400).json({ error: 'Please import at most 500 students at a time' });
    const created = [];
    const skipped = [];
    for (const r of rows) {
      const name = String(r.name || '').trim();
      const email = String(r.email || '').trim().toLowerCase();
      const rollNo = String(r.rollNo || '').trim();
      const section = String(r.section || '').trim() || null;
      if (!name || !email || !rollNo) {
        skipped.push({ who: email || name || '(blank row)', reason: 'name, email and roll number are all needed' });
        continue;
      }
      if (!/^\S+@\S+\.\S+$/.test(email)) {
        skipped.push({ who: email, reason: 'not a valid email' });
        continue;
      }
      if (await prisma.user.findUnique({ where: { email } })) {
        skipped.push({ who: email, reason: 'already has an account' });
        continue;
      }
      const password = tempPassword();
      await prisma.user.create({
        data: { name, email, passwordHash: await bcrypt.hash(password, 10), role: 'STUDENT', rollNo, section },
      });
      created.push({ name, email, rollNo, section: section || '', password });
    }
    res.json({ created, skipped });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to import students' });
  }
};

// POST /api/students/:id/reset-password -> { password }  (shown once)
exports.resetStudentPassword = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const u = id && (await prisma.user.findUnique({ where: { id } }));
    if (!u || u.role !== 'STUDENT') return res.status(404).json({ error: 'Student not found' });
    const password = tempPassword();
    await prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10) } });
    res.json({ password });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reset the password' });
  }
};

// ───────────────────────── Reports and release ─────────────────────────
// GET /api/reports/assignment/:id
exports.assignmentReport = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const a = id && (await prisma.assignment.findUnique({ where: { id }, include: { subject: true, questions: { orderBy: { number: 'asc' } } } }));
    if (!a) return res.status(404).json({ error: 'Assignment not found' });
    const subs = await prisma.submission.findMany({
      where: { assignmentId: id },
      include: { autoResult: { include: { questionResults: true } } },
      orderBy: { studentRoll: 'asc' },
    });
    const qNum = Object.fromEntries(a.questions.map((q) => [q.id, q.number]));
    const rows = subs.map((s) => ({
      id: s.id,
      name: s.studentName,
      roll: s.studentRoll,
      status: s.status,
      marks: s.marksObtained,
      maxMarks: s.maxMarks,
      submittedAt: s.submittedAt,
      questionMarks: Object.fromEntries((s.autoResult?.questionResults || []).map((r) => [qNum[r.questionId], r.marksAwarded])),
    }));
    const questions = a.questions.map((q) => {
      const vals = rows.map((r) => r.questionMarks[q.number]).filter((v) => typeof v === 'number');
      const avg = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
      return {
        number: q.number,
        text: q.text,
        maxMarks: q.marks,
        count: vals.length,
        average: avg === null ? null : Math.round(avg * 10) / 10,
        percent: avg === null || !q.marks ? null : Math.round((avg / q.marks) * 100),
      };
    });
    const marked = rows.filter((r) => r.marks !== null).map((r) => r.marks);
    const submittedIds = subs.map((s) => s.studentId).filter(Boolean);
    const notSubmitted = await prisma.user.findMany({
      where: { role: 'STUDENT', id: { notIn: submittedIds } },
      select: { name: true, rollNo: true, section: true },
      orderBy: { rollNo: 'asc' },
    });
    res.json({
      assignment: { id: a.id, title: a.title, subject: a.subject.name, maxMarks: a.maxMarks, holdMarks: a.holdMarks },
      summary: {
        submitted: rows.length,
        marked: marked.length,
        held: rows.filter((r) => r.status === 'CHECKED').length,
        average: marked.length ? Math.round((marked.reduce((x, y) => x + y, 0) / marked.length) * 10) / 10 : null,
        highest: marked.length ? Math.max(...marked) : null,
        lowest: marked.length ? Math.min(...marked) : null,
      },
      questions,
      rows,
      notSubmitted,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to build the report' });
  }
};

// POST /api/assignments/:id/release -> returns all held (CHECKED) marks to students at once
exports.releaseMarks = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid assignment id' });
    const held = await prisma.submission.findMany({
      where: { assignmentId: id, status: 'CHECKED', marksObtained: { not: null } },
      select: { id: true },
    });
    if (!held.length) return res.json({ released: 0 });
    await prisma.submission.updateMany({ where: { id: { in: held.map((h) => h.id) } }, data: { status: 'RETURNED' } });
    await prisma.activityLog.createMany({
      data: held.map((h) => ({ submissionId: h.id, action: 'Marks released to the student', byName: req.user.name })),
    });
    res.json({ released: held.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to release marks' });
  }
};


// ───────────────────────── Text the AI read ─────────────────────────
// GET /api/submissions/:id/text
exports.getText = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const s = id && (await prisma.submission.findUnique({ where: { id }, select: { extractedText: true } }));
    if (!s) return res.status(404).json({ error: 'Submission not found' });
    res.json({ text: s.extractedText || '' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load the text' });
  }
};

// PATCH /api/submissions/:id/text   body: { text }
exports.saveText = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const text = String(req.body.text ?? '');
    if (!id) return res.status(400).json({ error: 'Invalid submission id' });
    if (text.length > 200000) return res.status(400).json({ error: 'The text is too long' });
    const s = await prisma.submission.findUnique({ where: { id }, select: { id: true } });
    if (!s) return res.status(404).json({ error: 'Submission not found' });
    await prisma.submission.update({ where: { id }, data: { extractedText: text.trim() || null } });
    await logActivity(id, 'Text corrected by teacher', req.user.name);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save the text' });
  }
};


// ───────────────────────── Recent activity (Home page) ─────────────────────────
// GET /api/activity
exports.recentActivity = async (req, res) => {
  try {
    const rows = await prisma.activityLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { submission: { select: { studentName: true, assignmentTitle: true } } },
    });
    res.json(
      rows.map((r) => ({
        id: r.id,
        action: r.action,
        byName: r.byName,
        createdAt: r.createdAt,
        student: r.submission?.studentName || '',
        assignment: r.submission?.assignmentTitle || '',
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load recent activity' });
  }
};
