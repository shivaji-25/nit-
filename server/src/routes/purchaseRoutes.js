const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/purchaseController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.list
);
router.post('/', auth, requireRole('admin', 'production'), ctrl.create);

module.exports = router;
