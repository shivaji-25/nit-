const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/invoiceController');

const router = express.Router();

router.get(
  '/',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.list
);
router.get(
  '/credit-notes',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.listCreditNotes
);
router.get(
  '/credit-notes/:cnId/pdf',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.downloadCreditNotePdf
);
router.get(
  '/:id',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.getOne
);
router.get(
  '/:id/pdf',
  auth,
  requireRole('admin', 'accountant', 'owner'),
  ctrl.downloadPdf
);
router.post('/', auth, requireRole('admin'), ctrl.createFromOrder);
router.put('/:id', auth, requireRole('admin'), ctrl.update);
router.post('/:id/dispatch', auth, requireRole('admin'), ctrl.dispatch);
router.post('/:id/cancel', auth, requireRole('admin'), ctrl.cancel);

module.exports = router;
