const jwt = require('jsonwebtoken');

// Reads the `token` cookie, verifies it, attaches { id, name, email, role, rollNo } to req.user.
function requireAuth(req, res, next) {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ error: 'Not signed in' });
  }
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: p.id, name: p.name, email: p.email, role: p.role, rollNo: p.rollNo };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired, please sign in again' });
  }
}

// Usage: router.post('/', requireAuth, requireRole('ADMIN', 'TEACHER'), handler)
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do this' });
    }
    next();
  };
}

module.exports = { requireAuth, requireRole };
