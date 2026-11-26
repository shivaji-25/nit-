const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/reportController');

const router = express.Router();

router.get(
  '/dashboard/owner',
  auth,
  requireRole('owner', 'admin'),
  ctrl.ownerDashboard
);
router.get(
  '/:type',
  auth,
  requireRole('accountant', 'admin', 'owner'),
  ctrl.getReport
);

module.exports = router;
