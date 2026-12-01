const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const XLSX = require('xlsx');
const { assignmentReport } = require('./extrasController');

const prisma = new PrismaClient();
const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const tempPassword = () => crypto.randomBytes(6).toString('base64url'); // 8 characters

// ───────────────────────── Class import (temporary passwords) ─────────────────────────
// Same as the old import, but every new account must choose its own password at first sign in.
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
        data: {
          name,
          email,
          passwordHash: await bcrypt.hash(password, 10),
          role: 'STUDENT',
          rollNo,
          section,
          mustChangePassword: true,
        },
      });
      created.push({ name, email, rollNo, section: section || '', password });
    }
    res.json({ created, skipped });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to import students' });
  }
};

// ───────────────────────── Password resets ─────────────────────────
// Teachers can reset students. Only the admin can reset a teacher.
exports.resetUserPassword = async (req, res) => {
  try {
    const id = toId(req.params.id);
    const u = id && (await prisma.user.findUnique({ where: { id } }));
    if (!u || u.role === 'ADMIN') return res.status(404).json({ error: 'Account not found' });
    if (u.role === 'TEACHER' && req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only the admin can reset a teacher password' });
    }
    const password = tempPassword();
    await prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true, resetRequestedAt: null },
    });
    res.json({ password });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to reset the password' });
  }
};

// GET /api/password-requests -> people who pressed "Forgot password"
exports.passwordRequests = async (req, res) => {
  try {
    const roles = req.user.role === 'ADMIN' ? ['STUDENT', 'TEACHER'] : ['STUDENT'];
    const rows = await prisma.user.findMany({
      where: { resetRequestedAt: { not: null }, role: { in: roles } },
      select: { id: true, name: true, email: true, role: true, rollNo: true, resetRequestedAt: true },
      orderBy: { resetRequestedAt: 'desc' },
    });
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load password requests' });
  }
};

// ───────────────────────── Audit log ─────────────────────────
// GET /api/audit?q=&action=&days=&limit=
// The activity timeline of every copy in one place: who did what, to whose work, and when.
exports.auditLog = async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const action = String(req.query.action || '').trim();
    const days = Math.min(Math.max(Number(req.query.days) || 0, 0), 3650);
    const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 1000);

    const and = [];
    if (action) and.push({ action });
    if (days) and.push({ createdAt: { gte: new Date(Date.now() - days * 86400000) } });
    if (q) {
      const has = (field) => ({ [field]: { contains: q, mode: 'insensitive' } });
      and.push({
        OR: [
          has('byName'),
          has('action'),
          { submission: has('studentName') },
          { submission: has('studentRoll') },
          { submission: has('assignmentTitle') },
        ],
      });
    }

    const [rows, total, kinds] = await Promise.all([
      prisma.activityLog.findMany({
        where: and.length ? { AND: and } : undefined,
        orderBy: { createdAt: 'desc' },
        take: limit,
        include: { submission: { select: { studentName: true, studentRoll: true, assignmentTitle: true } } },
      }),
      prisma.activityLog.count({ where: and.length ? { AND: and } : undefined }),
      prisma.activityLog.groupBy({ by: ['action'], _count: { action: true }, orderBy: { action: 'asc' } }),
    ]);

    res.json({
      total,
      actions: kinds.map((k) => k.action),
      rows: rows.map((r) => ({
        id: r.id,
        action: r.action,
        byName: r.byName,
        createdAt: r.createdAt,
        submissionId: r.submissionId,
        student: r.submission?.studentName || '',
        roll: r.submission?.studentRoll || '',
        assignment: r.submission?.assignmentTitle || '',
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load the audit log' });
  }
};

// ───────────────────────── Excel export of one assignment ─────────────────────────
// Reuses the report the Results page already shows, so the file always matches the screen.
function runJson(handler, req) {
  return new Promise((resolve) => {
    const res = {
      code: 200,
      status(c) {
        this.code = c;
        return this;
      },
      json(data) {
        resolve({ code: this.code, data });
      },
    };
    handler(req, res);
  });
}

const STATUS_TEXT = {
  PENDING: 'Needs review',
  AUTO_CHECKED: 'Needs review',
  IN_REVIEW: 'Needs review',
  CHECKED: 'Marked (not yet shown)',
  RETURNED: 'Shown to student',
};

exports.assignmentExcel = async (req, res) => {
  try {
    const { code, data: rep } = await runJson(assignmentReport, req);
    if (code !== 200) return res.status(code).json(rep);

    const results = [
      ['Roll no.', 'Name', 'Status', 'Marks', 'Out of', ...rep.questions.map((q) => `Q${q.number}`), 'Submitted'],
      ...rep.rows.map((r) => [
        r.roll,
        r.name,
        STATUS_TEXT[r.status] || r.status,
        r.marks ?? '',
        r.maxMarks,
        ...rep.questions.map((q) => r.questionMarks[q.number] ?? ''),
        r.submittedAt ? new Date(r.submittedAt) : '',
      ]),
    ];
    const summary = [
      ['Assignment', rep.assignment.title],
      ['Subject', rep.assignment.subject],
      ['Maximum marks', rep.assignment.maxMarks],
      ['Submitted', rep.summary.submitted],
      ['Marked', rep.summary.marked],
      ['Average', rep.summary.average ?? ''],
      ['Highest', rep.summary.highest ?? ''],
      ['Lowest', rep.summary.lowest ?? ''],
      [],
      ['Question', 'Text', 'Out of', 'Average marks', 'Average %'],
      ...rep.questions.map((q) => [`Q${q.number}`, q.text, q.maxMarks, q.average ?? '', q.percent ?? '']),
    ];
    const missing = [['Roll no.', 'Name', 'Section'], ...rep.notSubmitted.map((s) => [s.rollNo, s.name, s.section || ''])];

    const wb = XLSX.utils.book_new();
    const add = (name, aoa, widths) => {
      const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
      ws['!cols'] = widths.map((w) => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, ws, name);
    };
    add('Results', results, [12, 26, 24, 8, 8, ...rep.questions.map(() => 6), 20]);
    add('Summary', summary, [20, 50, 10, 14, 10]);
    add('Not submitted', missing, [12, 26, 12]);

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', cellDates: true });
    const safe = String(rep.assignment.title).replace(/[^\w\-]+/g, '_').slice(0, 60) || 'results';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}-results.xlsx"`);
    res.send(buf);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to build the Excel file' });
  }
};