const express = require('express');
const { login, me, listUsers } = require('../controllers/authController');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.post('/login', login);
router.get('/me', auth, me);
router.get('/users', auth, requireRole('admin', 'owner'), listUsers);

module.exports = router;
