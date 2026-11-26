const mongoose = require('mongoose');
const Decimal = require('decimal.js');
const ProductionRun = require('../models/ProductionRun');
const Settings = require('../models/Settings');
const AuditLog = require('../models/AuditLog');
const { StockMovement, ITEM_TYPE_TO_MODEL } = require('../models/StockMovement');
const { Counter } = require('../models/Counter');
const bomService = require('./bomService');
const stockService = require('./stockService');
const unitService = require('./unitService');
const varianceService = require('./varianceService');
const { AppError } = require('../utils/errors');

function finiteNumber(value, field, { minimum = 0, integer = false } = {}) {
  if (value === null || value === undefined || value === '') {
    throw new AppError(`${field} is required`, 400);
  }
  const number = Number(value);
  if (
    !Number.isFinite(number) ||
    number < minimum ||
    (integer && !Number.isInteger(number))
  ) {
    throw new AppError(
      `${field} must be a ${integer ? 'whole number' : 'number'} greater than or equal to ${minimum}`,
      400
    );
  }
  return number;
}

function validateRunDate(value) {
  if (value === null || value === '') {
    throw new AppError('date must be a valid date', 400);
  }
  const runDate = new Date(value);
  if (Number.isNaN(runDate.getTime())) {
    throw new AppError('date must be a valid date', 400);
  }
  return runDate;
}

function validateNotes(value) {
  if (typeof value !== 'string' || value.length > 1000) {
    throw new AppError('notes must be text no longer than 1000 characters', 400);
  }
  return value;
}

function validateDamagedItems(items) {
  if (!Array.isArray(items)) {
    throw new AppError('damagedItems must be an array', 400);
  }
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || !mongoose.isValidObjectId(item.item)) {
      throw new AppError(`Damaged item #${index + 1} must reference a valid packaging item`, 400);
    }
    return {
      ...item,
      qty: finiteNumber(item.qty, `Damaged item #${index + 1} quantity`, {
        integer: true,
      }),
      unit: unitService.normalizeUnit(item.unit || 'piece'),
    };
  });
}

function validateIssuedMaterials(lines, plannedByItem) {
  if (!Array.isArray(lines)) {
    throw new AppError('issuedMaterials must be an array', 400);
  }
  return lines.map((line, index) => {
    if (!line || typeof line !== 'object' || !mongoose.isValidObjectId(line.item)) {
      throw new AppError(`Material #${index + 1} must reference a valid item`, 400);
    }
    const itemType = line.itemType || 'raw';
    if (!['raw', 'packaging'].includes(itemType)) {
      throw new AppError(`Material #${index + 1} has an invalid itemType`, 400);
    }
    const bomMatch = plannedByItem.get(String(line.item));
    const unit = unitService.normalizeUnit(line.unit || bomMatch?.unit);
    const plannedQty =
      line.plannedQty !== undefined
        ? finiteNumber(line.plannedQty, `Material #${index + 1} planned quantity`)
        : bomMatch
        ? unitService.convert(bomMatch.plannedQty, bomMatch.unit, unit)
        : 0;
    const actualQty = finiteNumber(line.actualQty, `Material #${index + 1} actual quantity`);
    return { ...line, itemType, unit, plannedQty, actualQty, bomMatch };
  });
}

async function createRun(payload, userId) {
  const {
    product: productId,
    batches = 1,
    date = new Date(),
    issuedMaterials = [],
    actualGoodOutput,
    damagedItems = [],
    cartonsUsed = 0,
    labourPaise = 0,
    powerGasPaise = 0,
    notes = '',
  } = payload || {};

  if (!mongoose.isValidObjectId(productId)) {
    throw new AppError('product must be a valid ID', 400);
  }
  const batchCount = finiteNumber(batches, 'batches', { minimum: 0.01 });
  const runDate = validateRunDate(date);
  const goodOutput = finiteNumber(actualGoodOutput, 'actualGoodOutput', {
    integer: true,
  });
  const cartons = finiteNumber(cartonsUsed, 'cartonsUsed', { integer: true });
  const labour = finiteNumber(labourPaise, 'labourPaise', { integer: true });
  const powerGas = finiteNumber(powerGasPaise, 'powerGasPaise', { integer: true });
  const runNotes = validateNotes(notes);
  const validatedDamagedItems = validateDamagedItems(damagedItems);
  if (!Array.isArray(issuedMaterials)) {
    throw new AppError('issuedMaterials must be an array', 400);
  }

  const session = await mongoose.startSession();
  const runId = new mongoose.Types.ObjectId();

  try {
    await session.withTransaction(async () => {
      const settings = await Settings.getSingleton(session);
      const tolerancePct = settings.varianceTolerancePct ?? 3;
      const plan = await bomService.getBomForProduct(productId, batchCount, session);
      const runNo = await Counter.nextNumber('run', runDate, session);

      const plannedByItem = new Map(
        plan.expectedLines.map((l) => [String(l.item), l])
      );

      const inputLines =
        issuedMaterials.length > 0
          ? issuedMaterials
          : plan.expectedLines.map((l) => ({
              item: l.item,
              itemType: l.itemType,
              plannedQty: l.plannedQty,
              actualQty: l.plannedQty,
              unit: l.unit,
            }));
      const validatedMaterials = validateIssuedMaterials(inputLines, plannedByItem);

      const processedMaterials = [];
      let rawAndExplicitMatCostPaise = 0;

      for (const line of validatedMaterials) {
        const itemType = line.itemType;
        const itemRefModel = ITEM_TYPE_TO_MODEL[itemType];
        const bomMatch = line.bomMatch;
        const unit = line.unit;
        const plannedQty = line.plannedQty;
        const actualQty = line.actualQty;

        let costPaise = 0;
        if (actualQty > 0) {
          const mov = await stockService.postMovement(session, {
            item: line.item,
            itemType,
            qtyOut: actualQty,
            unit,
            movementType: 'production_issue',
            sourceDocType: 'ProductionRun',
            sourceDocId: runId,
            date: runDate,
            userId,
            notes: `Production issue ${runNo}`,
          });
          costPaise = mov.valueOutPaise;
          rawAndExplicitMatCostPaise += costPaise;
        }

        processedMaterials.push({
          item: line.item,
          itemType,
          itemRefModel,
          name: line.name || bomMatch?.name || '',
          plannedQty,
          actualQty,
          unit,
          costPaise,
        });
      }

      const explicitlyIssuedIds = new Set(
        processedMaterials.map((m) => String(m.item))
      );

      // Packaging: pouches for good output (unless explicitly in issuedMaterials)
      let pouchesGoodCostPaise = 0;
      if (
        plan.product.pouchItem &&
        goodOutput > 0 &&
        !explicitlyIssuedIds.has(String(plan.product.pouchItem._id))
      ) {
        const pouchMov = await stockService.postMovement(session, {
          item: plan.product.pouchItem._id,
          itemType: 'packaging',
          qtyOut: goodOutput,
          unit: plan.product.pouchItem.baseUnit || 'piece',
          movementType: 'production_issue',
          sourceDocType: 'ProductionRun',
          sourceDocId: runId,
          date: runDate,
          userId,
          notes: `Pouches used in ${runNo}`,
        });
        pouchesGoodCostPaise = pouchMov.valueOutPaise;
      }

      // Damaged pouches -> production_wastage
      const processedDamaged = [];
      let damagedCostPaise = 0;
      for (const dmg of validatedDamagedItems) {
        const qty = dmg.qty;
        if (qty <= 0) continue;
        const dmgUnit = dmg.unit;
        const wastMov = await stockService.postMovement(session, {
          item: dmg.item,
          itemType: 'packaging',
          qtyOut: qty,
          unit: dmgUnit,
          movementType: 'production_wastage',
          sourceDocType: 'ProductionRun',
          sourceDocId: runId,
          date: runDate,
          userId,
          notes: `Damaged packaging in ${runNo}`,
        });
        damagedCostPaise += wastMov.valueOutPaise;
        processedDamaged.push({
          item: dmg.item,
          name: dmg.name || '',
          qty,
          unit: dmgUnit,
          costPaise: wastMov.valueOutPaise,
        });
      }

      // Cartons used
      let cartonsCostPaise = 0;
      if (
        plan.product.cartonItem &&
        cartons > 0 &&
        !explicitlyIssuedIds.has(String(plan.product.cartonItem._id))
      ) {
        const cartonMov = await stockService.postMovement(session, {
          item: plan.product.cartonItem._id,
          itemType: 'packaging',
          qtyOut: cartons,
          unit: plan.product.cartonItem.baseUnit || 'piece',
          movementType: 'production_issue',
          sourceDocType: 'ProductionRun',
          sourceDocId: runId,
          date: runDate,
          userId,
          notes: `Cartons used in ${runNo}`,
        });
        cartonsCostPaise = cartonMov.valueOutPaise;
      }

      const materialCostPaise =
        rawAndExplicitMatCostPaise +
        pouchesGoodCostPaise +
        damagedCostPaise +
        cartonsCostPaise;
      const totalCostPaise = materialCostPaise + labour + powerGas;
      const costPerPacketPaise =
        goodOutput > 0
          ? new Decimal(totalCostPaise).div(goodOutput).round().toNumber()
          : 0;

      if (goodOutput > 0) {
        await stockService.postMovement(session, {
          item: plan.product._id,
          itemType: 'finished',
          qtyIn: goodOutput,
          unit: 'packet',
          valueInPaise: totalCostPaise,
          movementType: 'production_output',
          sourceDocType: 'ProductionRun',
          sourceDocId: runId,
          date: runDate,
          userId,
          batchNo: runNo,
          notes: `Finished output ${runNo}`,
        });
      }

      const varianceResult = varianceService.evaluateRunVariances({
        issuedMaterials: processedMaterials,
        expectedOutput: plan.expectedOutputPackets,
        actualGoodOutput: goodOutput,
        tolerancePct,
      });

      await ProductionRun.create(
        [
          {
            _id: runId,
            runNo,
            date: runDate,
            product: plan.product._id,
            bom: plan.bom._id,
            batches: plan.batches,
            issuedMaterials: varianceResult.issuedMaterials,
            expectedOutput: plan.expectedOutputPackets,
            actualGoodOutput: goodOutput,
            yieldVariancePct: varianceResult.yieldVariancePct,
            yieldFlagged: varianceResult.yieldFlagged,
            damagedItems: processedDamaged,
            cartonsUsed: cartons,
            pouchesGoodCostPaise,
            cartonsCostPaise,
            labourPaise: labour,
            powerGasPaise: powerGas,
            materialCostPaise,
            totalCostPaise,
            costPerPacketPaise,
            tolerancePctUsed: varianceResult.tolerancePctUsed,
            hasAlerts: varianceResult.hasAlerts,
            status: 'completed',
            notes: runNotes,
            createdBy: userId,
          },
        ],
        { session }
      );
    });

    return ProductionRun.findById(runId)
      .populate('product', 'name packSize unit sellingPricePaise gstRate')
      .populate('bom', 'name batchOutputWeight batchOutputUnit')
      .populate('issuedMaterials.item', 'name baseUnit')
      .populate('damagedItems.item', 'name baseUnit')
      .populate('createdBy', 'name role');
  } finally {
    await session.endSession();
  }
}

async function updateRunOverheads(runId, payload, userId) {
  const { labourPaise, powerGasPaise, notes, reason = 'Overhead update' } =
    payload || {};

  if (!mongoose.isValidObjectId(runId)) {
    throw new AppError('Invalid production run ID', 400);
  }
  if (
    labourPaise === undefined &&
    powerGasPaise === undefined &&
    notes === undefined
  ) {
    throw new AppError('At least one overhead or note field must be provided', 400);
  }
  const updatedLabour =
    labourPaise === undefined
      ? undefined
      : finiteNumber(labourPaise, 'labourPaise', { integer: true });
  const updatedPowerGas =
    powerGasPaise === undefined
      ? undefined
      : finiteNumber(powerGasPaise, 'powerGasPaise', { integer: true });
  const updatedNotes = notes === undefined ? undefined : validateNotes(notes);
  if (typeof reason !== 'string' || reason.length > 250) {
    throw new AppError('reason must be text no longer than 250 characters', 400);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const run = await ProductionRun.findById(runId).session(session);
      if (!run) throw new AppError('ProductionRun not found', 404);

      const before = {
        labourPaise: run.labourPaise,
        powerGasPaise: run.powerGasPaise,
        totalCostPaise: run.totalCostPaise,
        costPerPacketPaise: run.costPerPacketPaise,
        notes: run.notes,
      };

      if (updatedLabour !== undefined) run.labourPaise = updatedLabour;
      if (updatedPowerGas !== undefined) run.powerGasPaise = updatedPowerGas;
      if (updatedNotes !== undefined) run.notes = updatedNotes;

      run.totalCostPaise =
        run.materialCostPaise + run.labourPaise + run.powerGasPaise;
      run.costPerPacketPaise =
        run.actualGoodOutput > 0
          ? new Decimal(run.totalCostPaise)
              .div(run.actualGoodOutput)
              .round()
              .toNumber()
          : 0;

      await run.save({ session });

      // Keep production_output movement valuation aligned with updated total cost
      await StockMovement.updateOne(
        {
          sourceDocType: 'ProductionRun',
          sourceDocId: run._id,
          movementType: 'production_output',
        },
        { $set: { valueInPaise: run.totalCostPaise } },
        { session }
      );

      const after = {
        labourPaise: run.labourPaise,
        powerGasPaise: run.powerGasPaise,
        totalCostPaise: run.totalCostPaise,
        costPerPacketPaise: run.costPerPacketPaise,
        notes: run.notes,
      };

      await AuditLog.create(
        [
          {
            entityType: 'ProductionRun',
            entityId: run._id,
            action: 'update',
            userId,
            before,
            after,
            reason,
          },
        ],
        { session }
      );
    });

    return ProductionRun.findById(runId)
      .populate('product', 'name packSize unit sellingPricePaise gstRate')
      .populate('bom', 'name batchOutputWeight batchOutputUnit')
      .populate('issuedMaterials.item', 'name baseUnit')
      .populate('damagedItems.item', 'name baseUnit')
      .populate('createdBy', 'name role');
  } finally {
    await session.endSession();
  }
}

module.exports = { createRun, updateRunOverheads };
