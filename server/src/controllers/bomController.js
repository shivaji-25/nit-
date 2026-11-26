const mongoose = require('mongoose');
const BOM = require('../models/BOM');
const Product = require('../models/Product');
const RawMaterial = require('../models/RawMaterial');
const PackagingItem = require('../models/PackagingItem');
const { ITEM_TYPE_TO_MODEL } = require('../models/StockMovement');
const bomService = require('../services/bomService');
const unitService = require('../services/unitService');
const { AppError, asyncHandler } = require('../utils/errors');

const LINE_MODELS = {
  raw: RawMaterial,
  packaging: PackagingItem,
};
const OUTPUT_UNITS = ['kg', 'g', 'litre', 'ml', 'piece'];

async function normalizeBomLines(lines = []) {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new AppError('At least one ingredient line is required', 400);
  }
  return Promise.all(lines.map(async (l, idx) => {
    if (!l || typeof l !== 'object') {
      throw new AppError(`Line #${idx + 1}: Invalid ingredient line`, 400);
    }
    if (typeof l.item !== 'string' || !mongoose.isValidObjectId(l.item)) {
      throw new AppError(`Line #${idx + 1}: Please select an ingredient item`, 400);
    }
    const itemType = l.itemType;
    const itemRefModel = ITEM_TYPE_TO_MODEL[itemType];
    if (!itemRefModel || !['raw', 'packaging'].includes(itemType)) {
      throw new AppError(`Line #${idx + 1}: Invalid BOM line itemType: ${itemType}`, 400);
    }
    const qty = Number(l.qtyPerBatch);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new AppError(`Line #${idx + 1}: Quantity per batch must be greater than zero`, 400);
    }
    const unit = unitService.normalizeUnit(l.unit);
    const item = await LINE_MODELS[itemType].findById(l.item);
    if (!item || !item.active) {
      throw new AppError(`Line #${idx + 1}: Ingredient item was not found or is inactive`, 400);
    }
    if (!unitService.areCompatible(unit, item.baseUnit)) {
      throw new AppError(
        `Line #${idx + 1}: Unit '${unit}' is incompatible with ingredient base unit '${item.baseUnit}'`,
        400
      );
    }
    return {
      item: l.item,
      itemType,
      itemRefModel,
      qtyPerBatch: qty,
      unit,
    };
  }));
}

function normalizeOutputUnit(unit) {
  const normalized = unitService.normalizeUnit(unit);
  if (!OUTPUT_UNITS.includes(normalized)) {
    throw new AppError(`Batch output unit must be one of: ${OUTPUT_UNITS.join(', ')}`, 400);
  }
  return normalized;
}

function validateBatchWeight(value) {
  const weight = Number(value);
  if (!Number.isFinite(weight) || weight <= 0) {
    throw new AppError('batchOutputWeight must be a positive number', 400);
  }
  return weight;
}

function validateOptionalId(value, field) {
  if (value !== null && value !== undefined && value !== '' && !mongoose.isValidObjectId(value)) {
    throw new AppError(`${field} must be a valid ID`, 400);
  }
}

async function validateOutputForProducts(unit, outputPackets, productIds) {
  for (const productId of productIds) {
    const product = await Product.findById(productId).select('unit');
    if (
      product &&
      !unitService.areCompatible(unit, product.unit) &&
      !outputPackets
    ) {
      throw new AppError('BOM output unit is incompatible with the linked product unit', 400);
    }
  }
}

const list = asyncHandler(async (_req, res) => {
  const boms = await BOM.find({ active: true })
    .populate('product', 'name packSize unit')
    .populate('lines.item', 'name baseUnit')
    .sort({ name: 1 });
  res.json({ boms });
});

const getForProduct = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    throw new AppError('Invalid product ID', 400);
  }
  const batches = Number(req.query.batches || 1);
  if (!Number.isFinite(batches) || batches <= 0) {
    throw new AppError('batches must be a positive number', 400);
  }
  const plan = await bomService.getBomForProduct(req.params.productId, batches);
  res.json(plan);
});

const create = asyncHandler(async (req, res) => {
  const {
    name,
    product = null,
    batchOutputWeight,
    batchOutputUnit = 'kg',
    batchOutputPackets = null,
    lines = [],
  } = req.body || {};

  if (typeof name !== 'string' || !name.trim()) {
    throw new AppError('name is required', 400);
  }
  const weight = validateBatchWeight(batchOutputWeight);
  const outputUnit = normalizeOutputUnit(batchOutputUnit);
  validateOptionalId(product, 'product');
  if (product && !(await Product.exists({ _id: product }))) {
    throw new AppError('Product not found', 400);
  }
  let outputPackets = null;
  if (batchOutputPackets !== null && batchOutputPackets !== undefined && batchOutputPackets !== '') {
    outputPackets = Number(batchOutputPackets);
    if (!Number.isFinite(outputPackets) || outputPackets <= 0) {
      throw new AppError('batchOutputPackets must be a positive number', 400);
    }
  }
  if (product) await validateOutputForProducts(outputUnit, outputPackets, [product]);

  let bom;
  try {
    bom = await BOM.create({
      name: name.trim(),
      product: product || null,
      batchOutputWeight: weight,
      batchOutputUnit: outputUnit,
      batchOutputPackets: outputPackets,
      lines: await normalizeBomLines(lines),
    });
  } catch (err) {
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      throw new AppError(err.message, 400);
    }
    throw err;
  }
  res.status(201).json({ bom });
});

const update = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Invalid BOM ID', 400);
  const input = req.body || {};
  const payload = {};
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim()) {
      throw new AppError('name cannot be empty', 400);
    }
    payload.name = input.name.trim();
  }
  if (input.batchOutputWeight !== undefined) {
    payload.batchOutputWeight = validateBatchWeight(input.batchOutputWeight);
  }
  if (input.batchOutputUnit !== undefined) {
    payload.batchOutputUnit = normalizeOutputUnit(input.batchOutputUnit);
  }
  if (input.batchOutputPackets !== undefined) {
    if (input.batchOutputPackets === null || input.batchOutputPackets === '') {
      payload.batchOutputPackets = null;
    } else {
      const packets = Number(input.batchOutputPackets);
      if (!Number.isFinite(packets) || packets <= 0) {
        throw new AppError('batchOutputPackets must be a positive number', 400);
      }
      payload.batchOutputPackets = packets;
    }
  }
  if (input.product !== undefined) {
    validateOptionalId(input.product, 'product');
    if (input.product && !(await Product.exists({ _id: input.product }))) {
      throw new AppError('Product not found', 400);
    }
    payload.product = input.product || null;
  }
  if (input.lines !== undefined) {
    payload.lines = await normalizeBomLines(input.lines);
  }
  if (Object.keys(payload).length === 0) {
    throw new AppError('At least one BOM field must be provided', 400);
  }
  if (payload.batchOutputUnit !== undefined || payload.batchOutputPackets !== undefined) {
    const existing = await BOM.findById(req.params.id).select(
      'batchOutputUnit batchOutputPackets product'
    );
    if (!existing) throw new AppError('BOM not found', 404);
    const linkedProducts = await Product.find({
      $or: [{ bom: req.params.id }, { _id: existing.product }],
    }).select('_id');
    const outputUnit = payload.batchOutputUnit || existing.batchOutputUnit;
    const outputPackets =
      payload.batchOutputPackets === undefined
        ? existing.batchOutputPackets
        : payload.batchOutputPackets;
    await validateOutputForProducts(
      outputUnit,
      outputPackets,
      linkedProducts.map((product) => product._id)
    );
  }
  let bom;
  try {
    bom = await BOM.findByIdAndUpdate(req.params.id, payload, {
      new: true,
      runValidators: true,
    });
  } catch (err) {
    if (err.name === 'ValidationError' || err.name === 'CastError') {
      throw new AppError(err.message, 400);
    }
    throw err;
  }
  if (!bom) throw new AppError('BOM not found', 404);
  res.json({ bom });
});

const remove = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError('Invalid BOM ID', 400);
  const session = await mongoose.startSession();
  let bom;
  try {
    await session.withTransaction(async () => {
      bom = await BOM.findByIdAndUpdate(
        req.params.id,
        { active: false, product: null },
        { new: true, session }
      );
      if (!bom) throw new AppError('BOM not found', 404);
      await Product.updateMany(
        { bom: req.params.id },
        { $set: { bom: null } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
  res.json({ message: 'BOM deactivated successfully', bom });
});

module.exports = { list, getForProduct, create, update, remove };
