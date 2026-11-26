const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/productionController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('production', 'admin', 'accountant', 'owner'),
  ctrl.list
);
router.get(
  '/:id',
  auth,
  requireRole('production', 'admin', 'accountant', 'owner'),
  ctrl.getOne
);
router.post('/', auth, requireRole('production', 'admin'), ctrl.create);
router.put('/:id', auth, requireRole('production', 'admin'), ctrl.update);

module.exports = router;
