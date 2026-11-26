const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/stockController');

const router = express.Router();

router.get(
  '/summary',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.summary
);
router.get(
  '/balance/:itemId',
  auth,
  requireRole('salesman', 'admin', 'production', 'accountant', 'owner'),
  ctrl.balance
);
router.get(
  '/ledger/:itemId',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.ledger
);
router.post('/opening', auth, requireRole('admin', 'production'), ctrl.postOpening);
router.post('/adjustment', auth, requireRole('admin', 'production'), ctrl.postAdjustment);

module.exports = router;
