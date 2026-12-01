const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { runAutoCheck, autoFinalize, logActivity } = require('./academicController').internals;

const prisma = new PrismaClient();
const PREFIX = '[Demo]';
const DOMAIN = '@demo.local';
const SUBJECT = 'Computer Networks (Demo)';

const GOOD =
  'Q1. An IP address is a unique numerical identifier given to every device on a network. IPv4 is 32-bit and written as four numbers like 192.168.1.1, while IPv6 is 128-bit and gives a much larger address space. Addresses are also divided into public addresses used on the internet and private addresses used inside a local network.\n' +
  'Q2. A hub is a simple device that broadcasts the data it receives to all ports, and it works at the physical layer. A switch is smarter. It keeps a MAC address table and forwards the data only to the correct port, and it works at the data link layer, so there is less traffic and fewer collisions.';
const AVERAGE =
  'Q1. An IP address is a unique number given to every device on a network. IPv4 is 32-bit and IPv6 is 128-bit.\n' +
  'Q2. A hub sends the data to all ports. A switch sends the data only to the device that needs it, so it is better than a hub and used in most networks today.';
const WEAK =
  'Q1. IP address is the address of a computer on the internet. It is used to connect to websites and send emails between people.\n' +
  'Q2. Hub and switch are both networking devices used to connect many computers together in an office or a lab. Switch is a newer and faster device.';
const COPIED = GOOD.replace('simple device that', 'basic device which').replace('much larger', 'very large');

const STUDENTS = [
  { name: 'Aarav Sharma (Demo)', rollNo: 'DEMO001', text: GOOD },
  { name: 'Diya Verma (Demo)', rollNo: 'DEMO002', text: AVERAGE },
  { name: 'Kabir Singh (Demo)', rollNo: 'DEMO003', text: WEAK },
  { name: 'Meera Joshi (Demo)', rollNo: 'DEMO004', text: COPIED },
];

const QUESTIONS = [
  {
    number: 1,
    text: 'What is an IP address? Explain its types.',
    marks: 10,
    correctAnswer: 'An IP address is a unique numerical identifier for a device on a network. IPv4 is 32-bit, IPv6 is 128-bit. Addresses can be public or private.',
    checklist: ['unique numerical identifier for a device', 'IPv4 is 32-bit', 'IPv6 is 128-bit', 'public and private addresses'],
  },
  {
    number: 2,
    text: 'Differentiate between a hub and a switch.',
    marks: 10,
    correctAnswer: 'A hub broadcasts data to all ports at the physical layer. A switch uses a MAC address table to forward data only to the right port at the data link layer.',
    checklist: ['hub broadcasts to all ports', 'switch forwards using MAC address table', 'hub works at physical layer', 'switch works at data link layer'],
  },
];

// POST /api/demo/load
exports.loadDemo = async (req, res) => {
  try {
    const exists = await prisma.assignment.findFirst({ where: { title: { startsWith: PREFIX } } });
    if (exists) return res.status(409).json({ error: 'Demo data is already loaded. Remove it first to load it again.' });

    const subject = await prisma.subject.upsert({ where: { name: SUBJECT }, update: {}, create: { name: SUBJECT, code: 'DEMO' } });
    const passwordHash = await bcrypt.hash('Demo@1234', 10);
    const students = [];
    for (const [i, s] of STUDENTS.entries()) {
      const email = `demo.student${i + 1}${DOMAIN}`;
      const u = await prisma.user.upsert({
        where: { email },
        update: {},
        create: { name: s.name, email, passwordHash, role: 'STUDENT', rollNo: s.rollNo, section: 'Demo' },
      });
      students.push(u);
    }

    const assignment = await prisma.assignment.create({
      data: {
        title: `${PREFIX} Computer Networks Quiz`,
        description: 'Sample assignment created by Load demo data.',
        subjectId: subject.id,
        maxMarks: 20,
        minWords: 20,
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        createdById: req.user.id,
        questions: { create: QUESTIONS },
      },
    });

    const summary = [];
    for (const [i, s] of STUDENTS.entries()) {
      try {
        const sub = await prisma.submission.create({
          data: {
            studentName: students[i].name,
            studentRoll: s.rollNo,
            subject: SUBJECT,
            assignmentTitle: assignment.title,
            maxMarks: assignment.maxMarks,
            assignmentId: assignment.id,
            studentId: students[i].id,
            extractedText: s.text,
          },
        });
        await logActivity(sub.id, 'Demo copy added', 'System');
        const out = await runAutoCheck(sub, assignment);
        if (out.readable && out.hasCriteria) await autoFinalize(sub, assignment, out);
        summary.push(s.rollNo);
      } catch (err) {
        console.error('Demo submission failed:', err.message);
      }
    }
    res.json({ ok: true, students: students.length, copies: summary.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load demo data' });
  }
};

// POST /api/demo/reset
exports.resetDemo = async (req, res) => {
  try {
    const list = await prisma.assignment.findMany({ where: { title: { startsWith: PREFIX } }, select: { id: true } });
    const ids = list.map((a) => a.id);
    if (ids.length) {
      await prisma.submission.deleteMany({ where: { assignmentId: { in: ids } } });
      await prisma.assignment.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.user.deleteMany({ where: { role: 'STUDENT', email: { endsWith: DOMAIN } } });
    const subj = await prisma.subject.findUnique({ where: { name: SUBJECT }, include: { _count: { select: { assignments: true } } } });
    if (subj && subj._count.assignments === 0) await prisma.subject.delete({ where: { id: subj.id } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not remove demo data' });
  }
};
