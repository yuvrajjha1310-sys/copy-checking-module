const express = require('express');
const router = express.Router();
const { signup, login, logout, me, faceStatus, faceEnroll, faceRemove, faceLogin, forgotPassword, changePassword } = require('../controllers/authController');
const { requireAuth } = require('../middleware/auth');

router.post('/signup', signup);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', requireAuth, me);
router.post('/forgot', forgotPassword);
router.post('/change-password', requireAuth, changePassword);

// Optional face login
router.post('/face/login', faceLogin);
router.get('/face', requireAuth, faceStatus);
router.post('/face/enroll', requireAuth, faceEnroll);
router.delete('/face', requireAuth, faceRemove);

module.exports = router;