const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/bomController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.list
);
router.get(
  '/for-product/:productId',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.getForProduct
);
router.post('/', auth, requireRole('admin'), ctrl.create);
router.put('/:id', auth, requireRole('admin'), ctrl.update);
router.delete('/:id', auth, requireRole('admin'), ctrl.remove);

module.exports = router;
