const mongoose = require('mongoose');
const stockService = require('../services/stockService');
const { AppError, asyncHandler } = require('../utils/errors');

const summary = asyncHandler(async (req, res) => {
  const rows = await stockService.summary(req.query.asOfDate || null);
  res.json({ items: rows });
});

const balance = asyncHandler(async (req, res) => {
  const bal = await stockService.getBalance(
    req.params.itemId,
    req.query.asOfDate || null
  );
  res.json({ balance: bal });
});

const ledger = asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const data = await stockService.getLedger(req.params.itemId, from || null, to || null);
  res.json(data);
});

const postOpening = asyncHandler(async (req, res) => {
  const {
    item,
    itemType,
    qty,
    unit,
    unitRatePaise = 0,
    date = new Date(),
    batchNo = '',
    notes = 'Opening stock',
  } = req.body || {};
  if (!item || !itemType || !unit || !(Number(qty) > 0)) {
    throw new AppError('item, itemType, unit, and positive qty are required', 400);
  }
  const session = await mongoose.startSession();
  let movement;
  try {
    await session.withTransaction(async () => {
      movement = await stockService.postMovement(session, {
        item,
        itemType,
        qtyIn: Number(qty),
        unit,
        unitRatePaise: Math.round(Number(unitRatePaise || 0)),
        movementType: 'opening',
        sourceDocType: 'OpeningBalance',
        sourceDocId: new mongoose.Types.ObjectId(),
        date,
        userId: req.user._id,
        batchNo,
        notes,
      });
    });
    res.status(201).json({ movement });
  } finally {
    await session.endSession();
  }
});

const postAdjustment = asyncHandler(async (req, res) => {
  const {
    item,
    itemType,
    qtyIn = 0,
    qtyOut = 0,
    unit,
    unitRatePaise = 0,
    date = new Date(),
    batchNo = '',
    notes = 'Stock adjustment',
  } = req.body || {};
  if (!item || !itemType || !unit || (!(Number(qtyIn) > 0) && !(Number(qtyOut) > 0))) {
    throw new AppError('item, itemType, unit, and positive qtyIn or qtyOut are required', 400);
  }
  const session = await mongoose.startSession();
  let movement;
  try {
    await session.withTransaction(async () => {
      movement = await stockService.postMovement(session, {
        item,
        itemType,
        qtyIn: Number(qtyIn || 0),
        qtyOut: Number(qtyOut || 0),
        unit,
        unitRatePaise: Math.round(Number(unitRatePaise || 0)),
        movementType: 'adjustment',
        sourceDocType: 'StockAdjustment',
        sourceDocId: new mongoose.Types.ObjectId(),
        date,
        userId: req.user._id,
        batchNo,
        notes,
      });
    });
    res.status(201).json({ movement });
  } finally {
    await session.endSession();
  }
});

module.exports = { summary, balance, ledger, postOpening, postAdjustment };
