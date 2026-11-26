const mongoose = require('mongoose');
const Order = require('../models/Order');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const Settings = require('../models/Settings');
const AuditLog = require('../models/AuditLog');
const { Counter, getFinancialYear } = require('../models/Counter');
const gstService = require('./gstService');
const stockService = require('./stockService');
const { AppError } = require('../utils/errors');

async function createInvoiceFromOrder(orderId, userId, { date = new Date() } = {}) {
  const session = await mongoose.startSession();
  let invoiceId;

  try {
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new AppError('Order not found', 404);
      if (order.status !== 'approved') {
        throw new AppError(
          `Order must be approved before invoicing (current: '${order.status}')`,
          400
        );
      }

      const customer = await Customer.findById(order.customer).session(session);
      if (!customer) throw new AppError('Customer not found', 404);

      const settings = await Settings.getSingleton(session);
      const taxType = gstService.getTaxType(settings.factoryState, customer.state);

      const invoiceLines = [];
      for (const l of order.lines) {
        const product = await Product.findById(l.product).session(session);
        if (!product) throw new AppError('Product not found', 404);

        const gst = gstService.calculateLineGst({
          qtyPackets: l.qtyPackets,
          ratePaise: l.pricePaise,
          gstRate: product.gstRate,
          taxType,
        });

        invoiceLines.push({
          product: product._id,
          productName: product.name,
          hsn: product.hsn,
          qtyPackets: l.qtyPackets,
          ratePaise: l.pricePaise,
          gstRate: product.gstRate,
          ...gst,
        });
      }

      const totals = gstService.calculateInvoiceTotals(invoiceLines);
      const invoiceNo = await Counter.nextNumber('invoice', date, session);
      const financialYear = getFinancialYear(date);

      const [inv] = await Invoice.create(
        [
          {
            invoiceNo,
            financialYear,
            order: order._id,
            customer: customer._id,
            customerName: customer.name,
            customerGstin: customer.gstin || '',
            customerState: customer.state,
            customerAddress: customer.address || '',
            placeOfSupply: customer.state,
            factoryState: settings.factoryState,
            factoryGstin: settings.factoryGstin || '',
            taxType,
            date: new Date(date),
            lines: invoiceLines,
            ...totals,
            status: 'issued',
            paidAmountPaise: 0,
            outstandingPaise: totals.grandTotalPaise,
            paymentStatus: 'unpaid',
            createdBy: userId,
          },
        ],
        { session }
      );

      order.status = 'invoiced';
      order.invoice = inv._id;
      await order.save({ session });
      invoiceId = inv._id;
    });

    return Invoice.findById(invoiceId)
      .populate('customer', 'name customerType state gstin address phone')
      .populate('order', 'orderNo status')
      .populate('creditNote')
      .populate('createdBy', 'name');
  } finally {
    await session.endSession();
  }
}

async function updateInvoice(invoiceId, payload, userId) {
  const { lines, placeOfSupply, reason = 'Invoice edit' } = payload || {};
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const invoice = await Invoice.findById(invoiceId).session(session);
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.status !== 'issued') {
        throw new AppError(
          `Cannot edit invoice in status '${invoice.status}'`,
          400
        );
      }

      const before = {
        placeOfSupply: invoice.placeOfSupply,
        lines: invoice.lines.map((l) => l.toObject()),
        grandTotalPaise: invoice.grandTotalPaise,
      };

      if (placeOfSupply) {
        invoice.placeOfSupply = placeOfSupply;
        invoice.taxType = gstService.getTaxType(invoice.factoryState, placeOfSupply);
      }

      const linesSource =
        Array.isArray(lines) && lines.length > 0 ? lines : invoice.lines;

      if (linesSource && linesSource.length > 0) {
        const updatedLines = [];
        for (const l of linesSource) {
          const product = await Product.findById(l.product).session(session);
          if (!product) throw new AppError('Product not found', 404);
          const gst = gstService.calculateLineGst({
            qtyPackets: Number(l.qtyPackets),
            ratePaise: Number(l.ratePaise),
            gstRate: product.gstRate,
            taxType: invoice.taxType,
          });
          updatedLines.push({
            product: product._id,
            productName: product.name,
            hsn: product.hsn,
            qtyPackets: Number(l.qtyPackets),
            ratePaise: Number(l.ratePaise),
            gstRate: product.gstRate,
            ...gst,
          });
        }
        const totals = gstService.calculateInvoiceTotals(updatedLines);
        invoice.lines = updatedLines;
        Object.assign(invoice, totals);
        
        // Recalculate outstanding after total change
        invoice.outstandingPaise = Math.max(0, invoice.grandTotalPaise - invoice.paidAmountPaise);
        if (invoice.outstandingPaise <= 0) {
          invoice.paymentStatus = 'paid';
        } else if (invoice.paidAmountPaise > 0) {
          invoice.paymentStatus = 'partial';
        } else {
          invoice.paymentStatus = 'unpaid';
        }
      }

      await invoice.save({ session });

      await AuditLog.create(
        [
          {
            entityType: 'Invoice',
            entityId: invoice._id,
            action: 'update',
            userId,
            before,
            after: {
              placeOfSupply: invoice.placeOfSupply,
              lines: invoice.lines.map((l) => l.toObject()),
              grandTotalPaise: invoice.grandTotalPaise,
            },
            reason,
          },
        ],
        { session }
      );
    });

    return Invoice.findById(invoiceId)
      .populate('customer', 'name customerType state gstin address phone')
      .populate('order', 'orderNo status')
      .populate('creditNote')
      .populate('createdBy', 'name');
  } finally {
    await session.endSession();
  }
}

async function dispatchInvoice(invoiceId, userId, { date = new Date() } = {}) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const invoice = await Invoice.findById(invoiceId).session(session);
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.status !== 'issued') {
        throw new AppError(
          `Invoice cannot be dispatched from status '${invoice.status}'`,
          400
        );
      }

      const before = { status: invoice.status };

      for (const line of invoice.lines) {
        await stockService.postMovement(session, {
          item: line.product,
          itemType: 'finished',
          qtyOut: line.qtyPackets,
          unit: 'packet',
          movementType: 'dispatch',
          sourceDocType: 'Invoice',
          sourceDocId: invoice._id,
          date,
          userId,
          notes: `Dispatched against Invoice ${invoice.invoiceNo}`,
        });
      }

      invoice.status = 'dispatched';
      invoice.dispatchedAt = new Date(date);
      invoice.dispatchedBy = userId;
      await invoice.save({ session });

      if (invoice.order) {
        await Order.updateOne(
          { _id: invoice.order },
          { $set: { status: 'dispatched' } },
          { session }
        );
      }

      await AuditLog.create(
        [
          {
            entityType: 'Invoice',
            entityId: invoice._id,
            action: 'dispatch',
            userId,
            before,
            after: { status: 'dispatched', dispatchedAt: invoice.dispatchedAt },
            reason: `Invoice ${invoice.invoiceNo} dispatched`,
          },
        ],
        { session }
      );
    });

    return Invoice.findById(invoiceId)
      .populate('customer', 'name customerType state gstin address phone')
      .populate('order', 'orderNo status')
      .populate('creditNote')
      .populate('createdBy', 'name');
  } finally {
    await session.endSession();
  }
}

async function cancelInvoice(invoiceId, userId, { reason, date = new Date() } = {}) {
  if (!reason || !String(reason).trim()) {
    throw new AppError('Cancellation reason is required to issue a credit note', 400);
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const invoice = await Invoice.findById(invoiceId).session(session);
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.status === 'cancelled') {
        throw new AppError('Invoice is already cancelled', 400);
      }

      const before = { status: invoice.status, creditNote: invoice.creditNote };
      const wasDispatched = invoice.status === 'dispatched';
      const creditNoteNo = await Counter.nextNumber('cn', date, session);
      const cnId = new mongoose.Types.ObjectId();

      if (wasDispatched) {
        for (const line of invoice.lines) {
          await stockService.postMovement(session, {
            item: line.product,
            itemType: 'finished',
            qtyIn: line.qtyPackets,
            unit: 'packet',
            movementType: 'return',
            sourceDocType: 'CreditNote',
            sourceDocId: cnId,
            date,
            userId,
            notes: `Stock returned on Credit Note ${creditNoteNo}`,
          });
        }
      }

      await CreditNote.create(
        [
          {
            _id: cnId,
            creditNoteNo,
            invoice: invoice._id,
            customer: invoice.customer,
            date: new Date(date),
            reason: String(reason).trim(),
            taxableTotalPaise: invoice.taxableTotalPaise,
            cgstTotalPaise: invoice.cgstTotalPaise,
            sgstTotalPaise: invoice.sgstTotalPaise,
            igstTotalPaise: invoice.igstTotalPaise,
            grandTotalPaise: invoice.grandTotalPaise,
            stockReturned: wasDispatched,
            createdBy: userId,
          },
        ],
        { session }
      );

      invoice.status = 'cancelled';
      invoice.creditNote = cnId;
      invoice.outstandingPaise = 0;
      await invoice.save({ session });

      await AuditLog.create(
        [
          {
            entityType: 'Invoice',
            entityId: invoice._id,
            action: 'cancel',
            userId,
            before,
            after: { status: 'cancelled', creditNoteNo },
            reason: String(reason).trim(),
          },
        ],
        { session }
      );
    });

    return Invoice.findById(invoiceId)
      .populate('customer', 'name customerType state gstin address phone')
      .populate('order', 'orderNo status')
      .populate('creditNote')
      .populate('createdBy', 'name');
  } finally {
    await session.endSession();
  }
}

module.exports = {
  createInvoiceFromOrder,
  updateInvoice,
  dispatchInvoice,
  cancelInvoice,
};
