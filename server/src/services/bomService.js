const Decimal = require('decimal.js');
const BOM = require('../models/BOM');
const Product = require('../models/Product');
const unitService = require('./unitService');
const { AppError } = require('../utils/errors');

async function getBomForProduct(productId, batches = 1, session = null) {
  const product = await Product.findById(productId)
    .populate('pouchItem')
    .populate('cartonItem')
    .session(session);
  if (!product) {
    throw new AppError('Product not found', 404);
  }

  let bom = null;
  if (product.bom) {
    bom = await BOM.findOne({ _id: product.bom, active: true })
      .populate('lines.item')
      .session(session);
  }
  if (!bom) {
    bom = await BOM.findOne({ product: product._id, active: true })
      .populate('lines.item')
      .session(session);
  }
  if (!bom) {
    throw new AppError(`No BOM configured for product '${product.name}'`, 404);
  }

  const batchCount = new Decimal(batches || 1);
  if (batchCount.lte(0)) {
    throw new AppError('batches must be positive', 400);
  }

  let packetsPerBatch;
  if (
    bom.batchOutputWeight &&
    unitService.areCompatible(bom.batchOutputUnit, product.unit)
  ) {
    const batchInProductUnit = unitService.convert(
      bom.batchOutputWeight,
      bom.batchOutputUnit,
      product.unit,
      { asDecimal: true }
    );
    packetsPerBatch = batchInProductUnit.div(product.packSize);
  } else if (bom.batchOutputPackets) {
    packetsPerBatch = new Decimal(bom.batchOutputPackets);
  } else {
    throw new AppError(
      `BOM '${bom.name}' cannot compute output packets for ${product.packSize} ${product.unit}`,
      400
    );
  }

  const expectedOutputPackets = packetsPerBatch.mul(batchCount).round().toNumber();
  const packetsPerCarton = product.packetsPerCarton || 20;

  const expectedLines = bom.lines.map((line) => ({
    item: line.item?._id || line.item,
    name: line.item?.name || '',
    itemType: line.itemType,
    qtyPerBatch: line.qtyPerBatch,
    plannedQty: new Decimal(line.qtyPerBatch).mul(batchCount).toNumber(),
    unit: line.unit,
  }));

  return {
    product,
    bom,
    batches: batchCount.toNumber(),
    batchOutputPacketsPerBatch: packetsPerBatch.toNumber(),
    expectedOutputPackets,
    expectedLines,
    packaging: {
      pouchItem: product.pouchItem || null,
      pouchesExpected: product.pouchItem ? expectedOutputPackets : 0,
      cartonItem: product.cartonItem || null,
      packetsPerCarton,
      cartonsExpected: product.cartonItem
        ? Math.floor(expectedOutputPackets / packetsPerCarton)
        : 0,
    },
  };
}

module.exports = { getBomForProduct };
