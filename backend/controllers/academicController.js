const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { gradeText, parseKeywords } = require('../utils/autoGrader');
const { gradeQuestions, aiGradeWhole, parseChecklist } = require('../utils/questionGrader');
const { extractText } = require('../utils/textExtract');
const { UPLOAD_ROOT } = require('../middleware/upload');

const prisma = new PrismaClient();

// ── Helpers ─────────────────────────────────────────────────

function toId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function removeFile(filePath) {
  if (filePath) fs.unlink(filePath, () => {});
}

// Middleware: after a request succeeds, write a line to the submission's activity timeline.
function logActivityOn(action) {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      const submissionId = toId(req.params.id);
      if (!submissionId || !req.user) return;
      prisma.activityLog
        .create({ data: { submissionId, action, byName: req.user.name } })
        .catch((err) => console.error('Activity log failed:', err.message));
    });
    next();
  };
}

async function logActivity(submissionId, action, byName) {
  try {
    await prisma.activityLog.create({ data: { submissionId, action, byName } });
  } catch (err) {
    console.error('Activity log failed:', err.message);
  }
}

// Validates the questions list sent by the teacher.
function parseQuestions(input) {
  if (!Array.isArray(input)) return { error: 'Questions must be a list' };
  const list = [];
  for (let i = 0; i < input.length; i++) {
    const q = input[i] || {};
    const text = String(q.text || '').trim();
    const marks = Number(q.marks);
    if (!text) return { error: `Question ${i + 1} has no text` };
    if (!Number.isInteger(marks) || marks <= 0) {
      return { error: `Question ${i + 1} needs marks as a positive whole number` };
    }
    list.push({
      number: i + 1,
      text,
      marks,
      correctAnswer: q.correctAnswer ? String(q.correctAnswer).trim() || null : null,
      checklist: parseChecklist(q.checklist),
    });
  }
  return { list };
}

// Runs the auto-grader for one submission and saves the result.
// Returns { result, readable, hasCriteria }. readable=false means no text could be read.
async function runAutoCheck(submission, assignment) {
  const text = submission.extractedText || '';
  if (!text.trim()) return { result: null, readable: false };

  const peers = await prisma.submission.findMany({
    where: {
      assignmentId: assignment.id,
      id: { not: submission.id },
      extractedText: { not: null },
    },
    select: { id: true, extractedText: true },
    take: 200,
  });

  const questions = await prisma.question.findMany({
    where: { assignmentId: assignment.id },
    orderBy: { number: 'asc' },
  });

  // Plagiarism, keywords and model-answer scores
  const g = gradeText({ text, assignment, peers });

  let hasCriteria = g.hasCriteria;
  let suggested = g.suggestedMarks;
  let feedback = g.feedback;
  let aiUsed = false;
  let needsReview = false;
  let lateDeduction = 0;
  let qResults = [];

  const hasKey = questions.some(
    (q) => (q.correctAnswer && q.correctAnswer.trim()) || parseChecklist(q.checklist).length
  );

  let selfMarked = false; // true when the AI marked without any teacher answer key
  let qg = null;
  if (questions.length) qg = await gradeQuestions({ text, questions });
  if (questions.length && qg && !qg.unavailable) {
    hasCriteria = true;
    selfMarked = !hasKey;
    qResults = qg.results;
    aiUsed = qg.aiUsed;

    let total = qg.total;
    const flagged = g.plagiarism >= (assignment.plagiarismThreshold || 70);
    if (flagged) total *= 0.5;

    const isLate = assignment.deadline && submission.submittedAt && new Date(submission.submittedAt) > assignment.deadline;
    if (isLate && assignment.latePenaltyPercent > 0) {
      lateDeduction = Math.round((total * assignment.latePenaltyPercent) / 100);
    }

    suggested = Math.max(0, Math.min(assignment.maxMarks, Math.round(total) - lateDeduction));
    needsReview = qg.needsReview || flagged || selfMarked;

    const lines = qResults.map((r) => {
      let line = `Q${r.number}: ${r.marksAwarded}/${r.maxMarks}.`;
      if (r.missedPoints.length) line += ` Missed: ${r.missedPoints.join('; ')}.`;
      if (r.feedback) line += ` ${r.feedback}`;
      return line;
    });
    if (flagged) lines.push(`Possible copying: ${Math.round(g.plagiarism)}% phrase overlap with another submission. Marks reduced; teacher review needed.`);
    if (lateDeduction) lines.push(`Late submission: ${lateDeduction} marks deducted.`);
    if (qg.needsReview && !selfMarked) lines.push('Some answers were not clear to the checker. Please review them.');
    if (qResults.some((r) => r.confidence <= 0.5 && !questions.find((q) => q.id === r.questionId && ((q.correctAnswer && q.correctAnswer.trim()) || parseChecklist(q.checklist).length)))) {
      lines.push('AI marked without an answer key for some questions, using its own knowledge. Please review before the marks are final.');
    }
    feedback = lines.join('\n');
  }

  if (!questions.length && !g.hasCriteria) {
    let w = null;
    try {
      w = await aiGradeWhole({ text, assignment });
    } catch (err) {
      console.error('AI whole-assignment marking failed:', err.message);
    }
    if (w) {
      hasCriteria = true;
      aiUsed = true;
      needsReview = true;
      let total = w.marks;
      if (g.plagiarism >= (assignment.plagiarismThreshold || 70)) total = Math.round(total * 0.5);
      const isLate = assignment.deadline && submission.submittedAt && new Date(submission.submittedAt) > assignment.deadline;
      if (isLate && assignment.latePenaltyPercent > 0) lateDeduction = Math.round((total * assignment.latePenaltyPercent) / 100);
      suggested = Math.max(0, Math.min(assignment.maxMarks, total - lateDeduction));
      feedback = [w.feedback, g.plagiarism >= (assignment.plagiarismThreshold || 70) ? `Possible copying: ${Math.round(g.plagiarism)}% overlap with another submission.` : '', 'AI marked without an answer key, using its own knowledge. Please review before the marks are final.'].filter(Boolean).join('\n');
    }
  }

  const data = {
    keywordScore: g.keywordScore,
    similarity: g.similarity,
    plagiarism: g.plagiarism,
    plagiarizedWith: g.plagiarizedWith,
    wordCount: g.wordCount,
    suggestedMarks: suggested,
    matchedKeywords: g.matchedKeywords,
    missingKeywords: g.missingKeywords,
    feedback,
    aiUsed,
    needsReview,
    lateDeduction,
  };

  const result = await prisma.autoResult.upsert({
    where: { submissionId: submission.id },
    create: { submissionId: submission.id, ...data },
    update: data,
  });

  await prisma.questionResult.deleteMany({ where: { autoResultId: result.id } });
  if (qResults.length) {
    await prisma.questionResult.createMany({
      data: qResults.map((r) => ({
        autoResultId: result.id,
        questionId: r.questionId,
        marksAwarded: r.marksAwarded,
        maxMarks: r.maxMarks,
        confidence: r.confidence,
        matchedPoints: r.matchedPoints,
        missedPoints: r.missedPoints,
        feedback: r.feedback || null,
      })),
    });
  }

  return { result, readable: true, hasCriteria };
}

// Saves the auto-check marks as final marks and returns the work to the student,
// so no teacher tick is needed. Work that needs a human look (possible copying,
// or answers the checker was unsure about) is left as AUTO_CHECKED for the teacher.
const AUTO_CHECKER_NAME = 'AI Auto-check';

async function autoFinalize(submission, assignment, out) {
  const r = out.result;
  if (r.needsReview) {
    await prisma.submission.update({ where: { id: submission.id }, data: { status: 'AUTO_CHECKED' } });
    return { final: false };
  }
  const marks = Math.max(0, Math.min(assignment.maxMarks, Math.round(r.suggestedMarks)));
  const held = !!assignment.holdMarks; // marks stay hidden until the teacher releases them
  await prisma.submission.update({
    where: { id: submission.id },
    data: {
      marksObtained: marks,
      remarks: r.feedback || null,
      status: held ? 'CHECKED' : 'RETURNED',
      checkerId: null,
      checkerName: AUTO_CHECKER_NAME,
      checkedAt: new Date(),
    },
  });
  return { final: true, marks, held };
}

function parseDeadline(v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? 'invalid' : d;
}

function parsePenalty(v) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
}

// ── Subjects ────────────────────────────────────────────────

exports.listSubjects = async (req, res) => {
  try {
    const subjects = await prisma.subject.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { assignments: true } } },
    });
    res.json(subjects);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load subjects' });
  }
};

exports.createSubject = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const code = req.body.code ? String(req.body.code).trim() : null;
    if (!name) return res.status(400).json({ error: 'Subject name is required' });

    const subject = await prisma.subject.create({ data: { name, code } });
    res.status(201).json(subject);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'A subject with that name already exists' });
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to create subject' });
  }
};

exports.deleteSubject = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid subject id' });

    const inUse = await prisma.assignment.count({ where: { subjectId: id } });
    if (inUse > 0) {
      return res.status(409).json({ error: 'This subject still has assignments. Delete them first.' });
    }
    await prisma.subject.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Subject not found' });
    console.error(err);
    res.status(500).json({ error: 'Failed to delete subject' });
  }
};

// ── Assignments ─────────────────────────────────────────────

exports.listAssignments = async (req, res) => {
  try {
    const where = {};
    const subjectId = toId(req.query.subjectId);
    if (subjectId) where.subjectId = subjectId;

    const isStudent = req.user.role === 'STUDENT';
    const assignments = await prisma.assignment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        description: true,
        maxMarks: true,
        deadline: true,
        minWords: true,
        latePenaltyPercent: true,
        holdMarks: true,
        maxAttempts: true,
        allowLate: true,
        createdAt: true,
        subject: { select: { id: true, name: true, code: true } },
        createdBy: { select: { name: true } },
        _count: { select: { submissions: true, questions: true } },
        ...(isStudent
          ? {
              submissions: {
                where: { studentId: req.user.id },
                select: { id: true, status: true, submittedAt: true, attempts: true },
              },
            }
          : {}),
      },
    });

    // Students never see the model answer or keywords (not selected above).
    res.json(
      assignments.map((a) => {
        if (!isStudent) return a;
        const { submissions, _count, ...rest } = a;
        return { ...rest, mySubmission: submissions[0] || null };
      })
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load assignments' });
  }
};

exports.getAssignment = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid assignment id' });

    const a = await prisma.assignment.findUnique({
      where: { id },
      include: {
        subject: true,
        createdBy: { select: { name: true } },
        questions: { orderBy: { number: 'asc' } },
      },
    });
    if (!a) return res.status(404).json({ error: 'Assignment not found' });

    if (req.user.role === 'STUDENT') {
      // Hide the answer key from students.
      const { modelAnswer, keywords, plagiarismThreshold, questions, ...safe } = a;
      return res.json({
        ...safe,
        questions: questions.map((q) => ({ id: q.id, number: q.number, text: q.text, marks: q.marks })),
      });
    }
    res.json(a);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load assignment' });
  }
};

exports.createAssignment = async (req, res) => {
  try {
    const b = req.body;
    const title = String(b.title || '').trim();
    const subjectId = toId(b.subjectId);
    if (!title) return res.status(400).json({ error: 'Title is required' });
    if (!subjectId) return res.status(400).json({ error: 'Please choose a subject' });

    const subject = await prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) return res.status(400).json({ error: 'Subject not found' });

    let maxMarks = b.maxMarks !== undefined ? Number(b.maxMarks) : 100;
    if (!Number.isInteger(maxMarks) || maxMarks <= 0) {
      return res.status(400).json({ error: 'Max marks must be a positive whole number' });
    }
    const minWords = b.minWords !== undefined ? Number(b.minWords) : 50;
    const threshold = b.plagiarismThreshold !== undefined ? Number(b.plagiarismThreshold) : 70;
    if (!Number.isInteger(minWords) || minWords < 0) {
      return res.status(400).json({ error: 'Minimum words must be a whole number' });
    }
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 100) {
      return res.status(400).json({ error: 'Plagiarism threshold must be between 1 and 100' });
    }
    const penalty = b.latePenaltyPercent !== undefined ? parsePenalty(b.latePenaltyPercent) : 0;
    if (penalty === null) return res.status(400).json({ error: 'Late penalty must be between 0 and 100' });
    const deadline = parseDeadline(b.deadline);
    if (deadline === 'invalid') return res.status(400).json({ error: 'Deadline is not a valid date' });
    const maxAttempts = b.maxAttempts !== undefined ? Number(b.maxAttempts) : 3;
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
      return res.status(400).json({ error: 'Attempts allowed must be between 1 and 10' });
    }

    let questionList = [];
    if (b.questions !== undefined) {
      const parsed = parseQuestions(b.questions);
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      questionList = parsed.list;
      if (questionList.length) maxMarks = questionList.reduce((s, q) => s + q.marks, 0);
    }

    const assignment = await prisma.assignment.create({
      data: {
        title,
        description: b.description ? String(b.description) : null,
        subjectId,
        maxMarks,
        deadline: deadline || null,
        modelAnswer: b.modelAnswer ? String(b.modelAnswer) : null,
        keywords: parseKeywords(b.keywords),
        minWords,
        plagiarismThreshold: threshold,
        latePenaltyPercent: penalty,
        holdMarks: !!b.holdMarks,
        maxAttempts,
        allowLate: b.allowLate === undefined ? true : !!b.allowLate,
        createdById: req.user.id,
        questions: { create: questionList },
      },
      include: { subject: true, questions: { orderBy: { number: 'asc' } } },
    });
    res.status(201).json(assignment);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create assignment' });
  }
};

exports.updateAssignment = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid assignment id' });
    const b = req.body;
    const data = {};

    if (b.title !== undefined) {
      const t = String(b.title).trim();
      if (!t) return res.status(400).json({ error: 'Title cannot be empty' });
      data.title = t;
    }
    if (b.description !== undefined) data.description = b.description ? String(b.description) : null;
    if (b.subjectId !== undefined) {
      const sid = toId(b.subjectId);
      if (!sid || !(await prisma.subject.findUnique({ where: { id: sid } }))) {
        return res.status(400).json({ error: 'Subject not found' });
      }
      data.subjectId = sid;
    }
    if (b.maxMarks !== undefined) {
      const m = Number(b.maxMarks);
      if (!Number.isInteger(m) || m <= 0) {
        return res.status(400).json({ error: 'Max marks must be a positive whole number' });
      }
      data.maxMarks = m;
    }
    if (b.minWords !== undefined) {
      const m = Number(b.minWords);
      if (!Number.isInteger(m) || m < 0) {
        return res.status(400).json({ error: 'Minimum words must be a whole number' });
      }
      data.minWords = m;
    }
    if (b.plagiarismThreshold !== undefined) {
      const t = Number(b.plagiarismThreshold);
      if (!Number.isInteger(t) || t < 1 || t > 100) {
        return res.status(400).json({ error: 'Plagiarism threshold must be between 1 and 100' });
      }
      data.plagiarismThreshold = t;
    }
    if (b.holdMarks !== undefined) data.holdMarks = !!b.holdMarks;
    if (b.allowLate !== undefined) data.allowLate = !!b.allowLate;
    if (b.maxAttempts !== undefined) {
      const m = Number(b.maxAttempts);
      if (!Number.isInteger(m) || m < 1 || m > 10) return res.status(400).json({ error: 'Attempts allowed must be between 1 and 10' });
      data.maxAttempts = m;
    }
    if (b.latePenaltyPercent !== undefined) {
      const p = parsePenalty(b.latePenaltyPercent);
      if (p === null) return res.status(400).json({ error: 'Late penalty must be between 0 and 100' });
      data.latePenaltyPercent = p;
    }
    if (b.deadline !== undefined) {
      const d = parseDeadline(b.deadline);
      if (d === 'invalid') return res.status(400).json({ error: 'Deadline is not a valid date' });
      data.deadline = d;
    }
    if (b.modelAnswer !== undefined) data.modelAnswer = b.modelAnswer ? String(b.modelAnswer) : null;
    if (b.keywords !== undefined) data.keywords = parseKeywords(b.keywords);

    let replaceQuestions = false;
    let questionList = [];
    if (b.questions !== undefined) {
      const parsed = parseQuestions(b.questions);
      if (parsed.error) return res.status(400).json({ error: parsed.error });
      questionList = parsed.list;
      replaceQuestions = true;
      if (questionList.length) data.maxMarks = questionList.reduce((s, q) => s + q.marks, 0);
    }

    let updated;
    if (replaceQuestions) {
      const out = await prisma.$transaction([
        prisma.question.deleteMany({ where: { assignmentId: id } }),
        prisma.assignment.update({
          where: { id },
          data: { ...data, questions: { create: questionList } },
          include: { subject: true, questions: { orderBy: { number: 'asc' } } },
        }),
      ]);
      updated = out[1];
    } else {
      updated = await prisma.assignment.update({
        where: { id },
        data,
        include: { subject: true, questions: { orderBy: { number: 'asc' } } },
      });
    }

    // Keep each submission's "out of" marks in step with the assignment.
    if (data.maxMarks !== undefined) {
      await prisma.submission.updateMany({ where: { assignmentId: id }, data: { maxMarks: data.maxMarks } });
    }
    res.json(updated);
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Assignment not found' });
    console.error(err);
    res.status(500).json({ error: 'Failed to update assignment' });
  }
};

exports.deleteAssignment = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid assignment id' });

    const submissions = await prisma.submission.count({ where: { assignmentId: id } });
    if (submissions > 0) {
      return res
        .status(409)
        .json({ error: 'Students have already submitted work for this assignment, so it cannot be deleted.' });
    }
    await prisma.assignment.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Assignment not found' });
    console.error(err);
    res.status(500).json({ error: 'Failed to delete assignment' });
  }
};

// POST /api/assignments/:id/recheck
// Re-runs the auto-check on every submission that a teacher has not started on yet.
exports.recheckAll = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid assignment id' });

    const assignment = await prisma.assignment.findUnique({ where: { id }, include: { subject: true } });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found' });

    const subs = await prisma.submission.findMany({
      where: {
        assignmentId: id,
        OR: [{ status: { in: ['PENDING', 'AUTO_CHECKED'] } }, { checkerName: AUTO_CHECKER_NAME }],
      },
    });

    let checked = 0;
    let skipped = 0;
    for (const s of subs) {
      try {
        const out = await runAutoCheck(s, assignment);
        if (out.readable && out.hasCriteria) {
          const fin = await autoFinalize(s, assignment, out);
          await logActivity(s.id, `Re-checked after the answer key changed, ${fin.final ? 'marked' : 'suggested'} ${out.result.suggestedMarks}/${assignment.maxMarks}`, req.user.name);
          checked++;
        } else {
          skipped++;
        }
      } catch (err) {
        console.error('Re-check failed for submission', s.id, err.message);
        skipped++;
      }
    }
    res.json({ total: subs.length, checked, skipped });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to re-check submissions' });
  }
};

// ── Student side ────────────────────────────────────────────

// POST /api/assignments/:id/submit   (multipart, field name "file")
exports.submitAssignment = async (req, res) => {
  const uploadedPath = req.file ? req.file.path : null;
  try {
    const id = toId(req.params.id);
    if (!id) {
      removeFile(uploadedPath);
      return res.status(400).json({ error: 'Invalid assignment id' });
    }
    if (!req.file) return res.status(400).json({ error: 'Please attach your file (PDF, DOCX or TXT)' });

    const assignment = await prisma.assignment.findUnique({
      where: { id },
      include: { subject: true },
    });
    if (!assignment) {
      removeFile(uploadedPath);
      return res.status(404).json({ error: 'Assignment not found' });
    }

    // One submission per student per assignment. Resubmitting is allowed until a teacher picks it up.
    const existing = await prisma.submission.findFirst({
      where: { assignmentId: id, studentId: req.user.id },
    });
    const pastDue = assignment.deadline && new Date() > assignment.deadline;
    if (pastDue && !assignment.allowLate) {
      removeFile(uploadedPath);
      return res.status(403).json({ error: 'The deadline has passed and this assignment does not accept late work.' });
    }
    if (existing && pastDue) {
      removeFile(uploadedPath);
      return res.status(409).json({ error: 'Resubmitting is closed after the deadline.' });
    }
    if (existing && (existing.attempts || 1) >= assignment.maxAttempts) {
      removeFile(uploadedPath);
      return res.status(409).json({ error: `You have used all ${assignment.maxAttempts} attempt(s) for this assignment.` });
    }
    const autoMarked = existing && existing.checkerName === AUTO_CHECKER_NAME;
    if (existing && !autoMarked && !['PENDING', 'AUTO_CHECKED'].includes(existing.status)) {
      removeFile(uploadedPath);
      return res.status(409).json({ error: 'Your teacher has already started checking this submission.' });
    }

    let text = '';
    let extractFailed = false;
    try {
      text = await extractText(req.file.path, req.file.mimetype, req.file.originalname);
    } catch (err) {
      console.error('Text extraction failed:', err.message);
      extractFailed = true;
    }

    const late = assignment.deadline && new Date() > assignment.deadline;
    const fileData = {
      copyFileName: req.file.originalname,
      copyFilePath: path.basename(req.file.path),
      copyFileType: req.file.mimetype,
      copyUploadedAt: new Date(),
      extractedText: text || null,
    };

    let submission;
    if (existing) {
      if (existing.copyFilePath) removeFile(path.join(UPLOAD_ROOT, existing.copyFilePath));
      submission = await prisma.submission.update({
        where: { id: existing.id },
        data: {
          ...fileData,
          submittedAt: new Date(),
          attempts: { increment: 1 },
          status: 'PENDING',
          marksObtained: null,
          remarks: null,
          checkerName: null,
          checkedAt: null,
          recheckNote: null,
          recheckRequestedAt: null,
          recheckStatus: null,
        },
      });
      await logActivity(submission.id, late ? 'Resubmitted (after deadline)' : 'Resubmitted by student', req.user.name);
    } else {
      submission = await prisma.submission.create({
        data: {
          studentName: req.user.name,
          studentRoll: req.user.rollNo || '-',
          subject: assignment.subject.name,
          assignmentTitle: assignment.title,
          maxMarks: assignment.maxMarks,
          assignmentId: assignment.id,
          studentId: req.user.id,
          ...fileData,
        },
      });
      await logActivity(submission.id, late ? 'Submitted (after deadline)' : 'Submitted by student', req.user.name);
    }

    // Auto-check
    let autoNote;
    try {
      const out = await runAutoCheck(submission, assignment);
      if (out.readable && out.hasCriteria) {
        const fin = await autoFinalize(submission, assignment, out);
        if (fin.final) {
          await logActivity(
            submission.id,
            `Auto-marked${out.result.aiUsed ? ' by AI' : ''}: ${fin.marks}/${assignment.maxMarks}. ${fin.held ? 'Held until the teacher releases marks.' : 'Returned to student.'}`,
            'System'
          );
          autoNote = fin.held
            ? 'Your work was checked. Your marks will be shown when your teacher releases them.'
            : `Your work was checked. You scored ${fin.marks}/${assignment.maxMarks}.`;
        } else {
          await logActivity(
            submission.id,
            `Auto-checked${out.result.aiUsed ? ' by AI' : ''}, suggested ${out.result.suggestedMarks}/${assignment.maxMarks} (needs teacher review)`,
            'System'
          );
          autoNote = 'Your work was received. Your teacher will review it before marks are shown.';
        }
      } else if (out.readable) {
        await logActivity(submission.id, 'Auto-check skipped: no answer key, model answer or keywords set. Manual checking needed.', 'System');
        autoNote = 'Your work was received.';
      } else {
        await logActivity(
          submission.id,
          extractFailed
            ? 'Auto-check skipped: the file could not be read. Manual checking needed.'
            : 'Auto-check skipped: no readable text found. Manual checking needed.',
          'System'
        );
        autoNote = 'Your work was received.';
      }
    } catch (err) {
      console.error('Auto-check failed:', err);
      await logActivity(submission.id, 'Auto-check failed. Manual checking needed.', 'System');
      autoNote = 'Your work was received.';
    }

    res.status(existing ? 200 : 201).json({ id: submission.id, message: autoNote });
  } catch (err) {
    removeFile(uploadedPath);
    console.error(err);
    res.status(500).json({ error: 'Failed to submit assignment' });
  }
};

// GET /api/my-submissions
// Students see marks and remarks once the work is returned (automatically, or by the teacher).
exports.mySubmissions = async (req, res) => {
  try {
    const rows = await prisma.submission.findMany({
      where: { studentId: req.user.id },
      orderBy: { submittedAt: 'desc' },
      select: {
        id: true,
        subject: true,
        assignmentTitle: true,
        submittedAt: true,
        status: true,
        maxMarks: true,
        marksObtained: true,
        remarks: true,
        checkerName: true,
        copyFileName: true,
        recheckStatus: true,
        recheckNote: true,
        assignment: { select: { id: true, deadline: true } },
        autoResult: {
          select: {
            questionResults: {
              select: {
                marksAwarded: true,
                maxMarks: true,
                matchedPoints: true,
                missedPoints: true,
                feedback: true,
                question: { select: { number: true, text: true, correctAnswer: true } },
              },
            },
          },
        },
      },
    });

    res.json(
      rows.map(({ autoResult, ...r }) => {
        if (r.status !== 'RETURNED') return { ...r, marksObtained: null, remarks: null, recheckStatus: null, recheckNote: null, feedback: [] };
        // The model answer is shown only after the deadline has passed.
        const showModel = r.assignment?.deadline && new Date() > new Date(r.assignment.deadline);
        const feedback = (autoResult?.questionResults || [])
          .map((q) => ({
            number: q.question.number,
            text: q.question.text,
            marksAwarded: q.marksAwarded,
            maxMarks: q.maxMarks,
            matchedPoints: q.matchedPoints,
            missedPoints: q.missedPoints,
            feedback: q.feedback,
            correctAnswer: showModel ? q.question.correctAnswer : null,
          }))
          .sort((a, b) => a.number - b.number);
        return { ...r, feedback };
      })
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load your submissions' });
  }
};

// ── Teacher side: auto-check review ─────────────────────────

exports.submissionDetail = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid submission id' });

    const s = await prisma.submission.findUnique({
      where: { id },
      include: {
        autoResult: {
          include: {
            questionResults: {
              orderBy: { questionId: 'asc' },
              include: { question: { select: { number: true, text: true } } },
            },
          },
        },
        activity: { orderBy: { createdAt: 'asc' } },
        assignment: { select: { id: true, title: true, maxMarks: true, plagiarismThreshold: true } },
      },
    });
    if (!s) return res.status(404).json({ error: 'Submission not found' });

    // The full extracted text can be large; send a short preview only.
    const { extractedText, ...rest } = s;
    res.json({
      ...rest,
      textPreview: extractedText ? extractedText.slice(0, 1500) : null,
      hasText: !!extractedText,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load submission' });
  }
};

exports.rerunAutoCheck = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid submission id' });

    const submission = await prisma.submission.findUnique({
      where: { id },
      include: { assignment: { include: { subject: true } } },
    });
    if (!submission) return res.status(404).json({ error: 'Submission not found' });
    if (!submission.assignment) {
      return res.status(400).json({ error: 'This submission is not linked to an assignment, so it cannot be auto-checked' });
    }

    // Try reading the file again if no text was saved earlier.
    if (!submission.extractedText && submission.copyFilePath) {
      try {
        const text = await extractText(
          path.join(UPLOAD_ROOT, submission.copyFilePath),
          submission.copyFileType || '',
          submission.copyFileName || submission.copyFilePath
        );
        if (text) {
          submission.extractedText = text;
          await prisma.submission.update({ where: { id }, data: { extractedText: text } });
        }
      } catch (err) {
        console.error('Re-extract failed:', err.message);
      }
    }

    const out = await runAutoCheck(submission, submission.assignment);
    if (!out.readable) {
      return res.status(422).json({ error: 'No readable text in this file. Please mark it manually.' });
    }

    let finalized = false;
    const canUpdate = ['PENDING', 'AUTO_CHECKED'].includes(submission.status) || submission.checkerName === AUTO_CHECKER_NAME;
    if (canUpdate && out.hasCriteria) {
      finalized = (await autoFinalize(submission, submission.assignment, out)).final;
    }
    await logActivity(id, `Auto-check re-run${out.result.aiUsed ? ' by AI' : ''}, ${finalized ? 'marked' : 'suggested'} ${out.result.suggestedMarks}/${submission.maxMarks}`, req.user.name);
    res.json(out.result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to run auto-check' });
  }
};

// PATCH /api/submissions/:id/accept-auto   body (optional): { marks, remarks }
// Teacher approves the suggestion as-is, or overrides marks/remarks.
exports.acceptAuto = async (req, res) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid submission id' });

    const s = await prisma.submission.findUnique({ where: { id }, include: { autoResult: true } });
    if (!s) return res.status(404).json({ error: 'Submission not found' });
    if (!s.autoResult) return res.status(400).json({ error: 'There is no auto-check result to accept' });
    if (['CHECKED', 'RETURNED'].includes(s.status)) {
      return res.status(409).json({ error: 'This submission has already been checked' });
    }

    const marks = req.body.marks !== undefined ? Number(req.body.marks) : s.autoResult.suggestedMarks;
    if (!Number.isInteger(marks) || marks < 0 || marks > s.maxMarks) {
      return res.status(400).json({ error: `Marks must be a whole number between 0 and ${s.maxMarks}` });
    }
    const remarks =
      req.body.remarks !== undefined ? String(req.body.remarks).trim() || null : s.autoResult.feedback;

    const updated = await prisma.submission.update({
      where: { id },
      data: {
        marksObtained: marks,
        remarks,
        status: 'CHECKED',
        checkerId: req.user.id,
        checkerName: req.user.name,
        checkedAt: new Date(),
      },
    });
    const changed = marks !== s.autoResult.suggestedMarks;
    await logActivity(
      id,
      changed ? `Marks set to ${marks}/${s.maxMarks} (auto-check suggested ${s.autoResult.suggestedMarks})` : `Auto-check accepted: ${marks}/${s.maxMarks}`,
      req.user.name
    );
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save marks' });
  }
};

// ── Analytics ───────────────────────────────────────────────

exports.stats = async (req, res) => {
  try {
    const [byStatus, bySubject, checked, flagged, recent, totals] = await Promise.all([
      prisma.submission.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.submission.groupBy({ by: ['subject'], _count: { _all: true } }),
      prisma.submission.findMany({
        where: { marksObtained: { not: null } },
        select: { subject: true, marksObtained: true, maxMarks: true },
      }),
      prisma.autoResult.count({ where: { plagiarism: { gte: 70 } } }),
      prisma.submission.findMany({
        where: { submittedAt: { gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) } },
        select: { submittedAt: true },
      }),
      Promise.all([prisma.submission.count(), prisma.assignment.count(), prisma.user.count({ where: { role: 'STUDENT' } })]),
    ]);

    // Average percentage per subject (marks / max marks)
    const acc = new Map();
    let sumPct = 0;
    checked.forEach((c) => {
      const pct = c.maxMarks ? (c.marksObtained / c.maxMarks) * 100 : 0;
      sumPct += pct;
      const cur = acc.get(c.subject) || { sum: 0, n: 0 };
      cur.sum += pct;
      cur.n += 1;
      acc.set(c.subject, cur);
    });

    // Submissions per day, last 14 days (oldest first)
    const perDay = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      perDay.push({ date: d.toISOString().slice(0, 10), count: 0, _t: d.getTime() });
    }
    recent.forEach((r) => {
      const d = new Date(r.submittedAt);
      d.setHours(0, 0, 0, 0);
      const slot = perDay.find((p) => p._t === d.getTime());
      if (slot) slot.count += 1;
    });

    res.json({
      totalSubmissions: totals[0],
      totalAssignments: totals[1],
      totalStudents: totals[2],
      averagePercent: checked.length ? Math.round((sumPct / checked.length) * 10) / 10 : null,
      possiblyCopied: flagged,
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      bySubject: bySubject.map((s) => ({
        subject: s.subject,
        count: s._count._all,
        averagePercent: acc.has(s.subject) ? Math.round((acc.get(s.subject).sum / acc.get(s.subject).n) * 10) / 10 : null,
      })),
      perDay: perDay.map(({ date, count }) => ({ date, count })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load stats' });
  }
};

exports.logActivityOn = logActivityOn;
// Used by extrasController (bulk upload, review queue, re-check)
exports.internals = { runAutoCheck, autoFinalize, logActivity, AUTO_CHECKER_NAME, removeFile, UPLOAD_ROOT };
