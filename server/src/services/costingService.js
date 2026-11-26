const mongoose = require('mongoose');
const Decimal = require('decimal.js');
const ProductionRun = require('../models/ProductionRun');
const Product = require('../models/Product');
const { AppError } = require('../utils/errors');
const { dateRangeFilter } = require('../utils/dateRange');

function computeRunCostBreakdown(run) {
  const good = Number(run.actualGoodOutput || 0);
  const materialCostPaise = Number(run.materialCostPaise || 0);
  const overheadTotalPaise =
    Number(run.labourPaise || 0) + Number(run.powerGasPaise || 0);
  const totalCostPaise = materialCostPaise + overheadTotalPaise;

  const materialPerPacketPaise =
    good > 0 ? new Decimal(materialCostPaise).div(good).round().toNumber() : 0;
  const overheadPerPacketPaise =
    good > 0 ? new Decimal(overheadTotalPaise).div(good).round().toNumber() : 0;
  const costPerPacketPaise =
    good > 0 ? new Decimal(totalCostPaise).div(good).round().toNumber() : 0;

  const sellingPricePaise = Number(run.product?.sellingPricePaise || 0);
  const marginPerPacketPaise = sellingPricePaise - costPerPacketPaise;
  const marginPct =
    sellingPricePaise > 0
      ? new Decimal(marginPerPacketPaise)
          .div(sellingPricePaise)
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : 0;

  return {
    runId: run._id,
    runNo: run.runNo,
    date: run.date,
    productId: run.product?._id || run.product,
    productName: run.product?.name || '',
    actualGoodOutput: good,
    materialCostPaise,
    labourPaise: run.labourPaise || 0,
    powerGasPaise: run.powerGasPaise || 0,
    overheadTotalPaise,
    totalCostPaise,
    materialPerPacketPaise,
    overheadPerPacketPaise,
    costPerPacketPaise,
    sellingPricePaise,
    marginPerPacketPaise,
    marginPct,
  };
}

async function getRunCosting(runId) {
  if (!mongoose.isValidObjectId(runId)) {
    throw new AppError('Invalid production run ID', 400);
  }
  const run = await ProductionRun.findById(runId)
    .populate('product', 'name packSize unit sellingPricePaise gstRate')
    .populate('issuedMaterials.item', 'name baseUnit')
    .populate('damagedItems.item', 'name baseUnit');
  if (!run) throw new AppError('ProductionRun not found', 404);
  return {
    ...computeRunCostBreakdown(run),
    issuedMaterials: run.issuedMaterials,
    damagedItems: run.damagedItems,
    pouchesGoodCostPaise: run.pouchesGoodCostPaise,
    cartonsCostPaise: run.cartonsCostPaise,
  };
}

async function getProductCostSummary({ from = null, to = null } = {}) {
  const filter = dateRangeFilter(from, to);

  const [runs, products] = await Promise.all([
    ProductionRun.find(filter)
      .populate('product', 'name packSize unit sellingPricePaise')
      .sort({ date: -1 }),
    Product.find({ active: true }).sort({ name: 1 }),
  ]);

  const byProd = new Map();
  for (const r of runs) {
    const pid = String(r.product?._id || r.product);
    if (!byProd.has(pid)) {
      byProd.set(pid, {
        productId: pid,
        productName: r.product?.name || '',
        sellingPricePaise: r.product?.sellingPricePaise || 0,
        runCount: 0,
        totalGoodPackets: 0,
        totalMaterialCostPaise: 0,
        totalOverheadPaise: 0,
        totalCostPaise: 0,
      });
    }
    const agg = byProd.get(pid);
    agg.runCount += 1;
    agg.totalGoodPackets += r.actualGoodOutput || 0;
    agg.totalMaterialCostPaise += r.materialCostPaise || 0;
    agg.totalOverheadPaise += (r.labourPaise || 0) + (r.powerGasPaise || 0);
    agg.totalCostPaise += r.totalCostPaise || 0;
  }

  const productSummaries = products.map((p) => {
    const agg = byProd.get(String(p._id));
    const totalGood = agg?.totalGoodPackets || 0;
    const totalCost = agg?.totalCostPaise || 0;
    const avgCostPerPacketPaise =
      totalGood > 0 ? new Decimal(totalCost).div(totalGood).round().toNumber() : 0;
    const marginPerPacketPaise =
      totalGood > 0 ? p.sellingPricePaise - avgCostPerPacketPaise : 0;
    const marginPct =
      totalGood > 0 && p.sellingPricePaise > 0
        ? new Decimal(marginPerPacketPaise)
            .div(p.sellingPricePaise)
            .mul(100)
            .toDecimalPlaces(2)
            .toNumber()
        : 0;

    return {
      productId: p._id,
      productName: p.name,
      packSize: p.packSize,
      unit: p.unit,
      sellingPricePaise: p.sellingPricePaise,
      runCount: agg?.runCount || 0,
      totalGoodPackets: totalGood,
      totalMaterialCostPaise: agg?.totalMaterialCostPaise || 0,
      totalOverheadPaise: agg?.totalOverheadPaise || 0,
      totalCostPaise: totalCost,
      avgCostPerPacketPaise,
      marginPerPacketPaise,
      marginPct,
    };
  });

  return {
    runs: runs.map(computeRunCostBreakdown),
    products: productSummaries,
  };
}

module.exports = {
  computeRunCostBreakdown,
  getRunCosting,
  getProductCostSummary,
};
