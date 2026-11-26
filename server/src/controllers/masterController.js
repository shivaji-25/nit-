const mongoose = require('mongoose');
const Product = require('../models/Product');
const Customer = require('../models/Customer');
const RawMaterial = require('../models/RawMaterial');
const PackagingItem = require('../models/PackagingItem');
const Supplier = require('../models/Supplier');
const PriceList = require('../models/PriceList');
const { User, ROLES } = require('../models/User');
const BOM = require('../models/BOM');
const unitService = require('../services/unitService');
const { resolvePricePaise } = require('../services/priceService');
const { AppError, asyncHandler } = require('../utils/errors');

function makeCrudHandlers(Model, { name, listFilter, populate, validateUpdate } = {}) {
  return {
    list: asyncHandler(async (req, res) => {
      const filter = listFilter ? listFilter(req) : {};
      let query = Model.find(filter).sort({ name: 1, createdAt: -1 });
      const popList = typeof populate === 'function' ? populate() : populate;
      if (popList) {
        for (const p of popList) query = query.populate(p);
      }
      const items = await query;
      res.json({ items });
    }),

    create: asyncHandler(async (req, res) => {
      try {
        const doc = await Model.create(req.body);
        res.status(201).json({ item: doc });
      } catch (err) {
        if (err.name === 'ValidationError' || err.code === 11000) {
          throw new AppError(err.message, 400);
        }
        throw err;
      }
    }),

    update: asyncHandler(async (req, res) => {
      try {
        if (validateUpdate) await validateUpdate(req);
        const doc = await Model.findByIdAndUpdate(req.params.id, req.body, {
          new: true,
          runValidators: true,
        });
        if (!doc) throw new AppError(`${name} not found`, 404);
        res.json({ item: doc });
      } catch (err) {
        if (err.name === 'ValidationError' || err.code === 11000) {
          throw new AppError(err.message, 400);
        }
        throw err;
      }
    }),

    remove: asyncHandler(async (req, res) => {
      const doc = await Model.findByIdAndUpdate(
        req.params.id,
        { active: false },
        { new: true }
      );
      if (!doc) throw new AppError(`${name} not found`, 404);
      res.json({ item: doc });
    }),
  };
}

const products = makeCrudHandlers(Product, {
  name: 'Product',
  populate: () => {
    const refs = [
      { path: 'pouchItem', select: 'name baseUnit' },
      { path: 'cartonItem', select: 'name baseUnit' },
      { path: 'bom', select: 'name batchOutputWeight batchOutputUnit' },
    ];
    return refs;
  },
  validateUpdate: async (req) => {
    if (req.body?.bom === undefined || req.body.bom === null || req.body.bom === '') return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new AppError('Invalid Product ID', 400);
    }
    if (!mongoose.isValidObjectId(req.body.bom)) {
      throw new AppError('bom must be a valid ID', 400);
    }
    if (!(await BOM.exists({ _id: req.body.bom, active: true }))) {
      throw new AppError('BOM not found or inactive', 400);
    }
    const [product, bom] = await Promise.all([
      Product.findById(req.params.id).select('unit'),
      BOM.findOne({ _id: req.body.bom, active: true }).select(
        'batchOutputUnit batchOutputPackets'
      ),
    ]);
    if (
      product &&
      bom &&
      !unitService.areCompatible(bom.batchOutputUnit, product.unit) &&
      !bom.batchOutputPackets
    ) {
      throw new AppError('BOM output unit is incompatible with the product unit', 400);
    }
  },
});

const customers = makeCrudHandlers(Customer, {
  name: 'Customer',
  listFilter: (req) => {
    if (req.user.role === 'salesman') {
      return { assignedSalesman: req.user._id, active: true };
    }
    return {};
  },
  populate: [{ path: 'assignedSalesman', select: 'name email' }],
});

const rawMaterials = makeCrudHandlers(RawMaterial, { name: 'RawMaterial' });
const packagingItems = makeCrudHandlers(PackagingItem, { name: 'PackagingItem' });
const suppliers = makeCrudHandlers(Supplier, { name: 'Supplier' });

const users = {
  list: asyncHandler(async (_req, res) => {
    const items = await User.find().select('-passwordHash').sort({ name: 1 });
    res.json({ items });
  }),

  create: asyncHandler(async (req, res) => {
    const { name, email, password, role, phone = '' } = req.body || {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      typeof role !== 'string' ||
      !name.trim() ||
      !email.trim()
    ) {
      throw new AppError('Name, email, password, and role are required', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      throw new AppError('A valid email address is required', 400);
    }
    if (password.length < 8) {
      throw new AppError('Password must be at least 8 characters', 400);
    }
    if (!ROLES.includes(role)) {
      throw new AppError(`Role must be one of: ${ROLES.join(', ')}`, 400);
    }

    try {
      const item = await User.create({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        passwordHash: await User.hashPassword(password),
        role,
        phone: String(phone).trim(),
      });
      res.status(201).json({ item });
    } catch (err) {
      if (err.name === 'ValidationError' || err.code === 11000) {
        throw new AppError(err.message, 400);
      }
      throw err;
    }
  }),

  update: asyncHandler(async (req, res) => {
    const { name, email, password, role, phone, active } = req.body || {};
    const changes = {};
    if (name !== undefined) {
      if (typeof name !== 'string') throw new AppError('Name must be a string', 400);
      if (!String(name).trim()) throw new AppError('Name cannot be empty', 400);
      changes.name = String(name).trim();
    }
    if (email !== undefined) {
      if (typeof email !== 'string') throw new AppError('Email must be a string', 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        throw new AppError('A valid email address is required', 400);
      }
      changes.email = String(email).trim().toLowerCase();
    }
    if (role !== undefined) {
      if (typeof role !== 'string' || !ROLES.includes(role)) {
        throw new AppError(`Role must be one of: ${ROLES.join(', ')}`, 400);
      }
      changes.role = role;
    }
    if (phone !== undefined) {
      if (typeof phone !== 'string') throw new AppError('Phone must be a string', 400);
      changes.phone = phone.trim();
    }
    if (active !== undefined) {
      if (typeof active !== 'boolean') throw new AppError('active must be a boolean', 400);
      changes.active = active;
    }
    if (password !== undefined && password !== '') {
      if (typeof password !== 'string') throw new AppError('Password must be a string', 400);
      if (password.length < 8) {
        throw new AppError('Password must be at least 8 characters', 400);
      }
      changes.passwordHash = await User.hashPassword(password);
    }
    if (Object.keys(changes).length === 0) {
      throw new AppError('At least one user field must be provided', 400);
    }

    const currentUserId = req.params.id === String(req.user._id);
    const changingOwnRole =
      currentUserId && changes.role !== undefined && changes.role !== req.user.role;
    const deactivatingOwnAccount = currentUserId && changes.active === false;
    if (changingOwnRole || deactivatingOwnAccount) {
      throw new AppError('You cannot change your own role or deactivate your account', 400);
    }

    try {
      const item = await User.findByIdAndUpdate(req.params.id, changes, {
        new: true,
        runValidators: true,
      });
      if (!item) throw new AppError('User not found', 404);
      res.json({ item });
    } catch (err) {
      if (err.name === 'ValidationError' || err.code === 11000) {
        throw new AppError(err.message, 400);
      }
      throw err;
    }
  }),

  remove: asyncHandler(async (req, res) => {
    if (req.params.id === String(req.user._id)) {
      throw new AppError('You cannot deactivate your own account', 400);
    }
    const item = await User.findByIdAndUpdate(
      req.params.id,
      { active: false },
      { new: true }
    );
    if (!item) throw new AppError('User not found', 404);
    res.json({ item });
  }),
};

const priceList = {
  list: asyncHandler(async (_req, res) => {
    const items = await PriceList.find()
      .populate('product', 'name packSize unit sellingPricePaise')
      .populate('customer', 'name customerType state')
      .sort({ createdAt: -1 });
    res.json({ items });
  }),

  upsert: asyncHandler(async (req, res) => {
    const { product, customer = null, pricePaise } = req.body || {};
    if (!product) throw new AppError('product is required', 400);
    if (!Number.isInteger(pricePaise) || pricePaise < 0) {
      throw new AppError('pricePaise must be a non-negative integer', 400);
    }
    const item = await PriceList.findOneAndUpdate(
      { product, customer: customer || null },
      { product, customer: customer || null, pricePaise },
      { upsert: true, new: true, runValidators: true }
    );
    res.status(201).json({ item });
  }),

  remove: asyncHandler(async (req, res) => {
    const item = await PriceList.findByIdAndDelete(req.params.id);
    if (!item) throw new AppError('PriceList entry not found', 404);
    res.json({ ok: true });
  }),

  resolve: asyncHandler(async (req, res) => {
    const { productId, customerId } = req.query;
    if (!productId) throw new AppError('productId query param is required', 400);
    const pricePaise = await resolvePricePaise(productId, customerId || null);
    res.json({ productId, customerId: customerId || null, pricePaise });
  }),
};

module.exports = {
  products,
  customers,
  rawMaterials,
  packagingItems,
  suppliers,
  users,
  priceList,
};
