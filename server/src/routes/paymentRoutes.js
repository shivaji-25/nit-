const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/paymentController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.list
);
router.get(
  '/receivables',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.receivables
);
router.post('/', auth, requireRole('admin', 'accountant'), ctrl.create);

module.exports = router;
