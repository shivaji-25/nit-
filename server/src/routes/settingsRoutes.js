const express = require('express');
const { getSettings, updateSettings } = require('../controllers/settingsController');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, getSettings);
router.put('/', auth, requireRole('admin'), updateSettings);

module.exports = router;
