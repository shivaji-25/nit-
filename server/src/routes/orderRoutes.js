const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/orderController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.list
);
router.get(
  '/customer-summary',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.customerSummary
);
router.get(
  '/:id',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.getOne
);
router.post('/', auth, requireRole('salesman', 'admin'), ctrl.create);
router.put('/:id', auth, requireRole('admin'), ctrl.edit);
router.post('/:id/approve', auth, requireRole('admin'), ctrl.approve);
router.post('/:id/reject', auth, requireRole('admin'), ctrl.reject);

module.exports = router;
