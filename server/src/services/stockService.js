const mongoose = require('mongoose');
const Decimal = require('decimal.js');
const { StockMovement, ITEM_TYPE_TO_MODEL } = require('../models/StockMovement');
const RawMaterial = require('../models/RawMaterial');
const PackagingItem = require('../models/PackagingItem');
const Product = require('../models/Product');
const unitService = require('./unitService');
const { AppError } = require('../utils/errors');

const MODEL_BY_TYPE = {
  raw: RawMaterial,
  packaging: PackagingItem,
  finished: Product,
};

async function resolveItemMeta(itemId, itemType, session = null) {
  const Model = MODEL_BY_TYPE[itemType];
  if (!Model) {
    throw new AppError(`Invalid itemType: ${itemType}`, 400);
  }
  const doc = await Model.findById(itemId).session(session);
  if (!doc) {
    throw new AppError(`Item not found for ${itemType}: ${itemId}`, 404);
  }
  const baseUnit =
    itemType === 'finished' ? 'packet' : unitService.normalizeUnit(doc.baseUnit);
  return {
    doc,
    baseUnit,
    itemRefModel: ITEM_TYPE_TO_MODEL[itemType],
  };
}

async function getBalance(itemId, asOfDate = null, session = null) {
  const objectId = new mongoose.Types.ObjectId(itemId);
  const match = { item: objectId };
  if (asOfDate) {
    match.date = { $lte: new Date(asOfDate) };
  }

  const agg = StockMovement.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$item',
        totalIn: { $sum: '$qtyIn' },
        totalOut: { $sum: '$qtyOut' },
        totalValueIn: { $sum: '$valueInPaise' },
        totalValueOut: { $sum: '$valueOutPaise' },
        unit: { $first: '$unit' },
      },
    },
  ]);
  if (session) agg.session(session);

  const rows = await agg;
  if (!rows.length) {
    return {
      itemId: String(itemId),
      qty: 0,
      valuePaise: 0,
      avgUnitCostPaise: 0,
      unit: null,
    };
  }

  const r = rows[0];
  const qty = new Decimal(r.totalIn || 0).minus(r.totalOut || 0);
  const valuePaise = new Decimal(r.totalValueIn || 0)
    .minus(r.totalValueOut || 0)
    .round()
    .toNumber();
  const avgUnitCostPaise = qty.gt(0)
    ? new Decimal(valuePaise).div(qty).toNumber()
    : 0;

  return {
    itemId: String(itemId),
    qty: qty.toNumber(),
    valuePaise,
    avgUnitCostPaise,
    unit: r.unit,
  };
}

async function postMovement(session, data) {
  const {
    item,
    itemType,
    qtyIn = 0,
    qtyOut = 0,
    unit,
    movementType,
    sourceDocType,
    sourceDocId,
    date = new Date(),
    userId,
    batchNo = '',
    expiry = null,
    notes = '',
    valueInPaise,
    valueOutPaise,
    unitRatePaise,
    allowNegative = false,
  } = data || {};

  if (!sourceDocType || !sourceDocId) {
    throw new AppError(
      'Every stock movement must link to sourceDocType and sourceDocId',
      400
    );
  }
  if (!userId) {
    throw new AppError('userId is required for stock movement', 400);
  }
  if (!unit) {
    throw new AppError('unit is required for stock movement', 400);
  }

  const meta = await resolveItemMeta(item, itemType, session);
  const normUnit = unitService.normalizeUnit(unit);
  const decIn = unitService.convert(qtyIn || 0, normUnit, meta.baseUnit, {
    asDecimal: true,
  });
  const decOut = unitService.convert(qtyOut || 0, normUnit, meta.baseUnit, {
    asDecimal: true,
  });

  if (decIn.lt(0) || decOut.lt(0) || (decIn.eq(0) && decOut.eq(0))) {
    throw new AppError('Stock movement must have positive qtyIn or qtyOut', 400);
  }

  const current = await getBalance(item, null, session);
  const curQty = new Decimal(current.qty);
  const curVal = new Decimal(current.valuePaise);

  if (decOut.gt(0) && !allowNegative && curQty.lt(decOut)) {
    throw new AppError(
      `Insufficient stock for ${meta.doc.name}: available ${curQty.toNumber()} ${meta.baseUnit}, requested ${decOut.toNumber()} ${meta.baseUnit}`,
      400
    );
  }

  let resolvedValueIn = 0;
  if (decIn.gt(0)) {
    if (valueInPaise !== undefined && valueInPaise !== null) {
      if (!Number.isInteger(valueInPaise) || valueInPaise < 0) {
        throw new AppError('valueInPaise must be a non-negative integer', 400);
      }
      resolvedValueIn = valueInPaise;
    } else if (unitRatePaise !== undefined && unitRatePaise !== null) {
      resolvedValueIn = new Decimal(unitRatePaise).mul(decIn).round().toNumber();
    }
  }

  let resolvedValueOut = 0;
  if (decOut.gt(0)) {
    if (valueOutPaise !== undefined && valueOutPaise !== null) {
      if (!Number.isInteger(valueOutPaise) || valueOutPaise < 0) {
        throw new AppError('valueOutPaise must be a non-negative integer', 400);
      }
      resolvedValueOut = valueOutPaise;
    } else if (curQty.gt(0) && curVal.gt(0)) {
      resolvedValueOut = curVal.mul(decOut).div(curQty).round().toNumber();
    }
  }

  const rawQty = decIn.gt(0) ? Number(qtyIn) : Number(qtyOut);
  const [created] = await StockMovement.create(
    [
      {
        item,
        itemType,
        itemRefModel: meta.itemRefModel,
        qtyIn: decIn.toNumber(),
        qtyOut: decOut.toNumber(),
        unit: meta.baseUnit,
        originalQty: rawQty,
        originalUnit: normUnit,
        valueInPaise: resolvedValueIn,
        valueOutPaise: resolvedValueOut,
        movementType,
        sourceDocType,
        sourceDocId,
        date: new Date(date),
        userId,
        batchNo,
        expiry,
        notes,
      },
    ],
    { session }
  );

  return created;
}

async function getLedger(itemId, from = null, to = null) {
  let itemDoc =
    (await RawMaterial.findById(itemId)) ||
    (await PackagingItem.findById(itemId)) ||
    (await Product.findById(itemId));
  if (!itemDoc) {
    throw new AppError('Item not found', 404);
  }

  let openingQty = new Decimal(0);
  let openingValuePaise = new Decimal(0);

  if (from) {
    const beforeRows = await StockMovement.aggregate([
      {
        $match: {
          item: new mongoose.Types.ObjectId(itemId),
          date: { $lt: new Date(from) },
        },
      },
      {
        $group: {
          _id: '$item',
          totalIn: { $sum: '$qtyIn' },
          totalOut: { $sum: '$qtyOut' },
          valIn: { $sum: '$valueInPaise' },
          valOut: { $sum: '$valueOutPaise' },
        },
      },
    ]);
    if (beforeRows.length) {
      openingQty = new Decimal(beforeRows[0].totalIn).minus(beforeRows[0].totalOut);
      openingValuePaise = new Decimal(beforeRows[0].valIn).minus(beforeRows[0].valOut);
    }
  }

  const query = { item: itemId };
  if (from || to) {
    query.date = {};
    if (from) query.date.$gte = new Date(from);
    if (to) {
      const end = new Date(to);
      if (typeof to === 'string' && to.length <= 10) end.setUTCHours(23, 59, 59, 999);
      query.date.$lte = end;
    }
  }

  const docs = await StockMovement.find(query)
    .populate('userId', 'name role')
    .sort({ date: 1, createdAt: 1, _id: 1 });

  let runningQty = openingQty;
  let runningVal = openingValuePaise;

  const entries = docs.map((d) => {
    runningQty = runningQty.plus(d.qtyIn).minus(d.qtyOut);
    runningVal = runningVal.plus(d.valueInPaise).minus(d.valueOutPaise);
    return {
      _id: d._id,
      date: d.date,
      movementType: d.movementType,
      sourceDocType: d.sourceDocType,
      sourceDocId: d.sourceDocId,
      qtyIn: d.qtyIn,
      qtyOut: d.qtyOut,
      unit: d.unit,
      valueInPaise: d.valueInPaise,
      valueOutPaise: d.valueOutPaise,
      runningQty: runningQty.toNumber(),
      runningValuePaise: runningVal.round().toNumber(),
      batchNo: d.batchNo,
      notes: d.notes,
      user: d.userId,
    };
  });

  return {
    item: itemDoc,
    openingQty: openingQty.toNumber(),
    openingValuePaise: openingValuePaise.round().toNumber(),
    entries,
    closingQty: runningQty.toNumber(),
    closingValuePaise: runningVal.round().toNumber(),
  };
}

async function summary(asOfDate = null) {
  const [raws, pkgs, prods] = await Promise.all([
    RawMaterial.find({ active: true }).sort({ name: 1 }),
    PackagingItem.find({ active: true }).sort({ name: 1 }),
    Product.find({ active: true }).sort({ name: 1 }),
  ]);

  const match = {};
  if (asOfDate) {
    const end = new Date(asOfDate);
    if (typeof asOfDate === 'string' && asOfDate.length <= 10) {
      end.setUTCHours(23, 59, 59, 999);
    }
    match.date = { $lte: end };
  }

  const grouped = await StockMovement.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$item',
        openingQty: {
          $sum: { $cond: [{ $eq: ['$movementType', 'opening'] }, '$qtyIn', 0] },
        },
        receiptsQty: {
          $sum: {
            $cond: [
              { $in: ['$movementType', ['purchase', 'production_output', 'return']] },
              '$qtyIn',
              0,
            ],
          },
        },
        issuesQty: {
          $sum: {
            $cond: [
              { $in: ['$movementType', ['production_issue', 'production_wastage', 'dispatch']] },
              '$qtyOut',
              0,
            ],
          },
        },
        adjIn: {
          $sum: { $cond: [{ $eq: ['$movementType', 'adjustment'] }, '$qtyIn', 0] },
        },
        adjOut: {
          $sum: { $cond: [{ $eq: ['$movementType', 'adjustment'] }, '$qtyOut', 0] },
        },
        totalIn: { $sum: '$qtyIn' },
        totalOut: { $sum: '$qtyOut' },
        valIn: { $sum: '$valueInPaise' },
        valOut: { $sum: '$valueOutPaise' },
      },
    },
  ]);

  const byItem = new Map(grouped.map((g) => [String(g._id), g]));

  const buildRows = (docs, itemType, unitFn, reorderFn) =>
    docs.map((doc) => {
      const g = byItem.get(String(doc._id)) || {};
      const closingQty = new Decimal(g.totalIn || 0).minus(g.totalOut || 0).toNumber();
      const valuePaise = new Decimal(g.valIn || 0)
        .minus(g.valOut || 0)
        .round()
        .toNumber();
      const avgUnitCostPaise =
        closingQty > 0 ? new Decimal(valuePaise).div(closingQty).toNumber() : 0;
      const reorderLevel = reorderFn(doc);
      return {
        item: doc._id,
        name: doc.name,
        itemType,
        unit: unitFn(doc),
        openingQty: Number(g.openingQty || 0),
        receiptsQty: Number(g.receiptsQty || 0),
        issuesQty: Number(g.issuesQty || 0),
        adjustmentQty: new Decimal(g.adjIn || 0).minus(g.adjOut || 0).toNumber(),
        closingQty,
        valuePaise,
        avgUnitCostPaise,
        reorderLevel,
        lowStock: reorderLevel > 0 && closingQty <= reorderLevel,
      };
    });

  return [
    ...buildRows(raws, 'raw', (d) => d.baseUnit, (d) => d.reorderLevel || 0),
    ...buildRows(pkgs, 'packaging', (d) => d.baseUnit, (d) => d.reorderLevel || 0),
    ...buildRows(prods, 'finished', () => 'packet', () => 0),
  ];
}

module.exports = {
  resolveItemMeta,
  postMovement,
  getBalance,
  getLedger,
  summary,
};
