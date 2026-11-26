const mongoose = require('mongoose');
const ProductionRun = require('../models/ProductionRun');
const productionService = require('../services/productionService');
const { AppError, asyncHandler } = require('../utils/errors');
const { dateRangeFilter } = require('../utils/dateRange');

const list = asyncHandler(async (req, res) => {
  const filter = dateRangeFilter(req.query.from, req.query.to);
  const runs = await ProductionRun.find(filter)
    .populate('product', 'name packSize unit sellingPricePaise')
    .populate('bom', 'name batchOutputWeight batchOutputUnit')
    .populate('issuedMaterials.item', 'name baseUnit')
    .populate('damagedItems.item', 'name baseUnit')
    .populate('createdBy', 'name role')
    .sort({ date: -1, createdAt: -1 });
  res.json({ runs });
});

const getOne = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError('Invalid production run ID', 400);
  }
  const run = await ProductionRun.findById(req.params.id)
    .populate('product', 'name packSize unit sellingPricePaise')
    .populate('bom', 'name batchOutputWeight batchOutputUnit')
    .populate('issuedMaterials.item', 'name baseUnit')
    .populate('damagedItems.item', 'name baseUnit')
    .populate('createdBy', 'name role');
  if (!run) throw new AppError('ProductionRun not found', 404);
  res.json({ run });
});

const create = asyncHandler(async (req, res) => {
  const run = await productionService.createRun(req.body, req.user._id);
  res.status(201).json({ run });
});

const update = asyncHandler(async (req, res) => {
  const run = await productionService.updateRunOverheads(
    req.params.id,
    req.body,
    req.user._id
  );
  res.json({ run });
});

module.exports = { list, getOne, create, update };
