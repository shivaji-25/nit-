const express = require('express');
const { auth, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/masterController');

const router = express.Router();

// Products
router.get(
  '/products',
  auth,
  requireRole('salesman', 'admin', 'production', 'accountant', 'owner'),
  ctrl.products.list
);
router.post('/products', auth, requireRole('admin'), ctrl.products.create);
router.put('/products/:id', auth, requireRole('admin'), ctrl.products.update);
router.delete('/products/:id', auth, requireRole('admin'), ctrl.products.remove);

// Customers
router.get(
  '/customers',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.customers.list
);
router.post('/customers', auth, requireRole('admin'), ctrl.customers.create);
router.put('/customers/:id', auth, requireRole('admin'), ctrl.customers.update);
router.delete('/customers/:id', auth, requireRole('admin'), ctrl.customers.remove);

// Raw Materials
router.get(
  '/raw-materials',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.rawMaterials.list
);
router.post('/raw-materials', auth, requireRole('admin'), ctrl.rawMaterials.create);
router.put('/raw-materials/:id', auth, requireRole('admin'), ctrl.rawMaterials.update);
router.delete('/raw-materials/:id', auth, requireRole('admin'), ctrl.rawMaterials.remove);

// Packaging Items
router.get(
  '/packaging',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.packagingItems.list
);
router.post('/packaging', auth, requireRole('admin'), ctrl.packagingItems.create);
router.put('/packaging/:id', auth, requireRole('admin'), ctrl.packagingItems.update);
router.delete('/packaging/:id', auth, requireRole('admin'), ctrl.packagingItems.remove);

// Suppliers
router.get(
  '/suppliers',
  auth,
  requireRole('admin', 'production', 'accountant', 'owner'),
  ctrl.suppliers.list
);
router.post('/suppliers', auth, requireRole('admin'), ctrl.suppliers.create);
router.put('/suppliers/:id', auth, requireRole('admin'), ctrl.suppliers.update);
router.delete('/suppliers/:id', auth, requireRole('admin'), ctrl.suppliers.remove);

// Team users
router.get('/users', auth, requireRole('admin'), ctrl.users.list);
router.post('/users', auth, requireRole('admin'), ctrl.users.create);
router.put('/users/:id', auth, requireRole('admin'), ctrl.users.update);
router.delete('/users/:id', auth, requireRole('admin'), ctrl.users.remove);

// Price List
router.get(
  '/price-list',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.priceList.list
);
router.get(
  '/price-list/resolve',
  auth,
  requireRole('salesman', 'admin', 'accountant', 'owner'),
  ctrl.priceList.resolve
);
router.post('/price-list', auth, requireRole('admin'), ctrl.priceList.upsert);
router.delete('/price-list/:id', auth, requireRole('admin'), ctrl.priceList.remove);

module.exports = router;
