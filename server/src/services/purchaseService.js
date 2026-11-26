const mongoose = require('mongoose');
const Decimal = require('decimal.js');
const Purchase = require('../models/Purchase');
const { Counter } = require('../models/Counter');
const { ITEM_TYPE_TO_MODEL } = require('../models/StockMovement');
const stockService = require('./stockService');
const { AppError } = require('../utils/errors');

async function createPurchase(payload, userId) {
  const { supplier, date = new Date(), invoiceRef = '', notes = '', lines } = payload || {};
  if (!supplier) throw new AppError('supplier is required', 400);
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new AppError('At least one purchase line is required', 400);
  }

  const session = await mongoose.startSession();
  let createdPurchase;

  try {
    await session.withTransaction(async () => {
      const processedLines = lines.map((line) => {
        const qty = Number(line.qty);
        const ratePaise = Number(line.ratePaise);
        if (!line.item || !line.itemType || !line.unit) {
          throw new AppError('Purchase line requires item, itemType, unit', 400);
        }
        if (!(qty > 0)) {
          throw new AppError('Purchase line qty must be > 0', 400);
        }
        if (!Number.isInteger(ratePaise) || ratePaise < 0) {
          throw new AppError('Purchase ratePaise must be integer paise >= 0', 400);
        }
        if (line.expiry && Number.isNaN(new Date(line.expiry).getTime())) {
          throw new AppError('Purchase line expiry must be a valid date', 400);
        }
        const itemRefModel = ITEM_TYPE_TO_MODEL[line.itemType];
        if (!itemRefModel || !['raw', 'packaging'].includes(line.itemType)) {
          throw new AppError(`Invalid purchase itemType: ${line.itemType}`, 400);
        }
        const lineTotalPaise = new Decimal(qty).mul(ratePaise).round().toNumber();
        return {
          item: line.item,
          itemType: line.itemType,
          itemRefModel,
          qty,
          unit: line.unit,
          batchNo: String(line.batchNo || '').trim(),
          expiry: line.expiry ? new Date(line.expiry) : null,
          ratePaise,
          lineTotalPaise,
        };
      });

      const totalPaise = processedLines.reduce((acc, l) => acc + l.lineTotalPaise, 0);
      const purchaseNo = await Counter.nextNumber('pur', date, session);

      const [purchase] = await Purchase.create(
        [
          {
            purchaseNo,
            supplier,
            date: new Date(date),
            invoiceRef,
            notes: String(notes || '').trim(),
            lines: processedLines,
            totalPaise,
            createdBy: userId,
          },
        ],
        { session }
      );

      for (const line of processedLines) {
        await stockService.postMovement(session, {
          item: line.item,
          itemType: line.itemType,
          qtyIn: line.qty,
          unit: line.unit,
          valueInPaise: line.lineTotalPaise,
          movementType: 'purchase',
          sourceDocType: 'Purchase',
          sourceDocId: purchase._id,
          date,
          userId,
          batchNo: line.batchNo,
          expiry: line.expiry,
          notes: [
            `Purchase ${purchaseNo}`,
            invoiceRef ? `Bill: ${invoiceRef}` : '',
            notes ? String(notes).trim() : '',
          ].filter(Boolean).join(' | '),
        });
      }

      createdPurchase = purchase;
    });

    return Purchase.findById(createdPurchase._id)
      .populate('supplier', 'name state')
      .populate('lines.item', 'name baseUnit')
      .populate('createdBy', 'name role');
  } finally {
    await session.endSession();
  }
}

module.exports = { createPurchase };
