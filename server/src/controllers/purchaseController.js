const Purchase = require('../models/Purchase');
const purchaseService = require('../services/purchaseService');
const { asyncHandler } = require('../utils/errors');

const list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = new Date(req.query.from);
    if (req.query.to) {
      const end = new Date(req.query.to);
      if (req.query.to.length <= 10) end.setUTCHours(23, 59, 59, 999);
      filter.date.$lte = end;
    }
  }
  const purchases = await Purchase.find(filter)
    .populate('supplier', 'name state')
    .populate('lines.item', 'name baseUnit')
    .populate('createdBy', 'name')
    .sort({ date: -1, createdAt: -1 });
  res.json({ purchases });
});

const create = asyncHandler(async (req, res) => {
  const purchase = await purchaseService.createPurchase(req.body, req.user._id);
  res.status(201).json({ purchase });
});

module.exports = { list, create };
