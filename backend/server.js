require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const submissionsRouter = require('./routes/submissions');
const academicRouter = require('./routes/academic');
const authRouter = require('./routes/auth');

const app = express();

// credentials: true + an explicit origin (not '*') is required for the
// httpOnly session cookie to be sent/accepted cross-origin from Vite's dev server.
app.use(cors({
  origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', authRouter);
// academic routes (subjects, assignments, student submit, stats) live directly under /api
app.use('/api', academicRouter);
app.use('/api/submissions', submissionsRouter);

app.get('/', (req, res) => {
  res.send('Copy/Assignment Checking API is running');
});

// Turns upload problems (wrong file type, file too large) into a clean JSON error
// instead of an HTML error page.
app.use((err, req, res, next) => {
  if (err && (err.name === 'MulterError' || err.isUploadError)) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message;
    return res.status(400).json({ error: message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
