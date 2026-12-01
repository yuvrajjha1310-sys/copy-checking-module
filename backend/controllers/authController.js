const { PrismaClient, Prisma } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const prisma = new PrismaClient();

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: false, // set to true once served over https
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function signToken(user) {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role, rollNo: user.rollNo },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    rollNo: user.rollNo,
    mustChangePassword: !!user.mustChangePassword,
  };
}

// POST /api/auth/signup   body: { name, email, password, role?: 'TEACHER'|'STUDENT', rollNo? }
// The very first account ever created becomes ADMIN. Nobody else can self-register as ADMIN.
exports.signup = async (req, res) => {
  try {
    const { name, email, password, role, rollNo } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ error: 'An account with that email already exists' });
    }

    const userCount = await prisma.user.count();
    let finalRole = role === 'STUDENT' ? 'STUDENT' : 'TEACHER';
    if (userCount === 0) finalRole = 'ADMIN';

    if (finalRole === 'STUDENT' && !rollNo) {
      return res.status(400).json({ error: 'Roll number is required for students' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: finalRole,
        rollNo: finalRole === 'STUDENT' ? String(rollNo).trim() : null,
      },
    });

    res.cookie('token', signToken(user), COOKIE_OPTIONS);
    res.status(201).json(publicUser(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create account' });
  }
};

// POST /api/auth/login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Incorrect email or password' });
    }

    res.cookie('token', signToken(user), COOKIE_OPTIONS);
    res.json(publicUser(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to sign in' });
  }
};

// ─────────────────────────────────────────────────────────────
// Optional face login
// The browser turns a face into 128 numbers (a "descriptor"). Only those numbers
// are stored, never a photo. Matching is 1-to-1: the person types their email,
// and the new descriptor is compared only with that account's saved ones.
// Admins cannot use face login (passwords only).
// ─────────────────────────────────────────────────────────────

const FACE_THRESHOLD = Number(process.env.FACE_MATCH_THRESHOLD) || 0.5; // lower = stricter
const FACE_SAMPLES = 3;
const FACE_MAX_FAILS = 5;
const FACE_LOCK_MS = 10 * 60 * 1000;
const faceFails = new Map();

function toDescriptor(d) {
  if (!Array.isArray(d) || d.length !== 128) return null;
  const out = d.map(Number);
  return out.every((n) => Number.isFinite(n)) ? out : null;
}

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < 128; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

function faceKey(req, email) {
  return `${req.ip}|${String(email).toLowerCase()}`;
}

function faceLocked(key) {
  const e = faceFails.get(key);
  if (!e) return false;
  if (Date.now() - e.first > FACE_LOCK_MS) {
    faceFails.delete(key);
    return false;
  }
  return e.count >= FACE_MAX_FAILS;
}

function faceFail(key) {
  const e = faceFails.get(key);
  if (!e || Date.now() - e.first > FACE_LOCK_MS) faceFails.set(key, { count: 1, first: Date.now() });
  else e.count += 1;
}

// GET /api/auth/face -> { enrolled, enrolledAt }
exports.faceStatus = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    res.json({ enrolled: Array.isArray(user?.faceDescriptors), enrolledAt: user?.faceEnrolledAt || null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to read face login status' });
  }
};

// POST /api/auth/face/enroll   body: { password, descriptors: [[128 numbers] x3] }
exports.faceEnroll = async (req, res) => {
  try {
    if (req.user.role === 'ADMIN') {
      return res.status(403).json({ error: 'Face login is not available for admin accounts' });
    }
    const { password, descriptors } = req.body;
    if (!password) return res.status(400).json({ error: 'Please enter your password to turn on face login' });
    const list = Array.isArray(descriptors) ? descriptors.map(toDescriptor) : [];
    if (list.length !== FACE_SAMPLES || list.some((d) => !d)) {
      return res.status(400).json({ error: `Please capture ${FACE_SAMPLES} face samples` });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Incorrect password' });
    }

    // All samples must be the same person.
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (distance(list[i], list[j]) > FACE_THRESHOLD) {
          return res.status(400).json({ error: 'The samples did not look like the same face. Please try again in good light.' });
        }
      }
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { faceDescriptors: list, faceEnrolledAt: new Date() },
    });
    res.json({ enrolled: true, enrolledAt: updated.faceEnrolledAt });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to turn on face login' });
  }
};

// DELETE /api/auth/face -> remove the saved face data
exports.faceRemove = async (req, res) => {
  try {
    await prisma.user.update({
      where: { id: req.user.id },
      data: { faceDescriptors: Prisma.DbNull, faceEnrolledAt: null },
    });
    res.json({ enrolled: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to remove face data' });
  }
};

// POST /api/auth/face/login   body: { email, descriptor: [128 numbers] }
exports.faceLogin = async (req, res) => {
  try {
    const { email } = req.body;
    const probe = toDescriptor(req.body.descriptor);
    if (!email || !probe) return res.status(400).json({ error: 'email and a face scan are required' });

    const key = faceKey(req, email);
    if (faceLocked(key)) {
      return res.status(429).json({ error: 'Too many failed face scans. Use your password, or try again in a few minutes.' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    const stored =
      user && user.role !== 'ADMIN' && Array.isArray(user.faceDescriptors)
        ? user.faceDescriptors.map(toDescriptor).filter(Boolean)
        : [];
    const best = stored.length ? Math.min(...stored.map((d) => distance(d, probe))) : Infinity;

    // One message for every failure, so it does not reveal which emails exist.
    if (best > FACE_THRESHOLD) {
      faceFail(key);
      return res.status(401).json({ error: 'Face not recognised. Try again, or sign in with your password.' });
    }

    faceFails.delete(key);
    res.cookie('token', signToken(user), COOKIE_OPTIONS);
    res.json(publicUser(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to sign in with face' });
  }
};

// POST /api/auth/logout
exports.logout = (req, res) => {
  res.clearCookie('token', { httpOnly: true, sameSite: 'lax', secure: false });
  res.status(204).send();
};

// GET /api/auth/me
exports.me = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) return res.status(401).json({ error: 'Account no longer exists' });
    res.json(publicUser(user));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load your account' });
  }
};

// ─────────────────────────────────────────────────────────────
// Forgot password / change password
// There is no email service. "Forgot password" tells the teacher (or the admin, for
// teacher accounts), who then issues a temporary password in Class setup.
// That temporary password must be replaced at the next sign in.
// ─────────────────────────────────────────────────────────────
const forgotHits = new Map(); // ip -> { count, first }
const FORGOT_MAX = 10;
const FORGOT_WINDOW_MS = 60 * 60 * 1000;

// POST /api/auth/forgot   body: { email }
// Always answers the same way, so it never reveals which emails have accounts.
exports.forgotPassword = async (req, res) => {
  const reply = { ok: true, message: 'If that email has an account, your teacher has been told. They will give you a temporary password.' };
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'Please enter your email' });

    const e = forgotHits.get(req.ip);
    if (!e || Date.now() - e.first > FORGOT_WINDOW_MS) forgotHits.set(req.ip, { count: 1, first: Date.now() });
    else if (++e.count > FORGOT_MAX) return res.status(429).json({ error: 'Too many requests. Please try again in an hour.' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (user && user.role !== 'ADMIN') {
      await prisma.user.update({ where: { id: user.id }, data: { resetRequestedAt: new Date() } });
    }
    res.json(reply);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send the request' });
  }
};

// POST /api/auth/change-password   body: { currentPassword, newPassword }
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Enter your current password and a new one' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ error: 'The new password must be at least 8 characters' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'The new password must be different from the current one' });
    }
    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      return res.status(401).json({ error: 'Your current password is not correct' });
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false, resetRequestedAt: null },
    });
    res.cookie('token', signToken(updated), COOKIE_OPTIONS);
    res.json(publicUser(updated));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to change the password' });
  }
};