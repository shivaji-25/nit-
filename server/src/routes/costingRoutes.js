const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/costingController');

const router = express.Router();

router.get(
  '/summary',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.summary
);
router.get(
  '/run/:runId',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.runDetail
);

module.exports = router;
