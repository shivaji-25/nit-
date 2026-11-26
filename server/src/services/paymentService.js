const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const { Counter } = require('../models/Counter');
const { AppError } = require('../utils/errors');
const { parseDate } = require('../utils/dateRange');

const PAYMENT_MODES = ['cash', 'upi', 'bank_transfer', 'cheque'];

function getAgeBucket(ageDays) {
  if (ageDays <= 30) return '0-30';
  if (ageDays <= 60) return '31-60';
  if (ageDays <= 90) return '61-90';
  return '90+';
}

async function recordPayment(payload, userId) {
  const {
    invoice: invoiceId,
    amountPaise,
    mode = 'upi',
    referenceNo = '',
    date = new Date(),
    notes = '',
  } = payload || {};

  if (!mongoose.isValidObjectId(invoiceId)) {
    throw new AppError('invoice must be a valid ID', 400);
  }
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new AppError('amountPaise must be a positive integer', 400);
  }
  if (!PAYMENT_MODES.includes(mode)) {
    throw new AppError('Invalid payment mode', 400);
  }
  const paymentDate = parseDate(date, 'date');
  if (typeof referenceNo !== 'string' || referenceNo.length > 120) {
    throw new AppError('referenceNo must be text no longer than 120 characters', 400);
  }
  if (typeof notes !== 'string' || notes.length > 1000) {
    throw new AppError('notes must be text no longer than 1000 characters', 400);
  }

  const session = await mongoose.startSession();
  let paymentId;

  try {
    await session.withTransaction(async () => {
      const invoice = await Invoice.findById(invoiceId).session(session);
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.status === 'cancelled') {
        throw new AppError('Cannot record payment against a cancelled invoice', 400);
      }

      const existing = await Payment.aggregate([
        { $match: { invoice: invoice._id } },
        { $group: { _id: '$invoice', paidPaise: { $sum: '$amountPaise' } } },
      ]).session(session);

      const paidSoFar = existing[0]?.paidPaise || 0;
      const remaining = invoice.grandTotalPaise - paidSoFar;
      if (amountPaise > remaining) {
        throw new AppError(
          `Payment (${amountPaise} paise) exceeds remaining invoice balance (${remaining} paise)`,
          400
        );
      }

      const paymentNo = await Counter.nextNumber('pay', paymentDate, session);
      const [created] = await Payment.create(
        [
          {
            paymentNo,
            customer: invoice.customer,
            invoice: invoice._id,
            amountPaise,
            mode,
            referenceNo,
            date: paymentDate,
            notes,
            createdBy: userId,
          },
        ],
        { session }
      );
      paymentId = created._id;
      
      // Update invoice payment status
      const newPaidAmount = paidSoFar + amountPaise;
      const newOutstanding = invoice.grandTotalPaise - newPaidAmount;
      
      invoice.paidAmountPaise = newPaidAmount;
      invoice.outstandingPaise = newOutstanding;
      
      if (newOutstanding <= 0) {
        invoice.paymentStatus = 'paid';
      } else if (newPaidAmount > 0) {
        invoice.paymentStatus = 'partial';
      } else {
        invoice.paymentStatus = 'unpaid';
      }
      
      await invoice.save({ session });
    });

    return Payment.findById(paymentId)
      .populate('customer', 'name customerType state')
      .populate('invoice', 'invoiceNo grandTotalPaise date status')
      .populate('createdBy', 'name');
  } finally {
    await session.endSession();
  }
}

async function getReceivables(asOfDate = new Date()) {
  const asOf = parseDate(asOfDate, 'asOfDate', true);

  const invoices = await Invoice.find({
    status: { $ne: 'cancelled' },
    date: { $lte: asOf },
  })
    .populate('customer', 'name customerType state phone')
    .sort({ date: 1 });

  const paymentsAgg = await Payment.aggregate([
    { $match: { date: { $lte: asOf } } },
    { $group: { _id: '$invoice', paidPaise: { $sum: '$amountPaise' } } },
  ]);

  const paidByInvoice = new Map(
    paymentsAgg.map((p) => [String(p._id), p.paidPaise || 0])
  );

  const invoiceList = [];
  const customerMap = new Map();

  for (const inv of invoices) {
    const paidPaise = paidByInvoice.get(String(inv._id)) || 0;
    const outstandingPaise = Math.max(0, inv.grandTotalPaise - paidPaise);
    const ageDays = Math.max(
      0,
      Math.floor((asOf.getTime() - new Date(inv.date).getTime()) / 86400000)
    );
    const bucket = getAgeBucket(ageDays);

    invoiceList.push({
      invoiceId: inv._id,
      invoiceNo: inv.invoiceNo,
      date: inv.date,
      customerId: inv.customer?._id || inv.customer,
      customerName: inv.customerName,
      customerState: inv.customerState,
      status: inv.status,
      grandTotalPaise: inv.grandTotalPaise,
      paidPaise,
      outstandingPaise,
      ageDays,
      ageBucket: bucket,
    });

    const cid = String(inv.customer?._id || inv.customer);
    if (!customerMap.has(cid)) {
      customerMap.set(cid, {
        customerId: cid,
        customerName: inv.customerName,
        customerType: inv.customer?.customerType || '',
        state: inv.customerState,
        invoicedPaise: 0,
        paidPaise: 0,
        outstandingPaise: 0,
        bucket0_30: 0,
        bucket31_60: 0,
        bucket61_90: 0,
        bucket90Plus: 0,
      });
    }
    const c = customerMap.get(cid);
    c.invoicedPaise += inv.grandTotalPaise;
    c.paidPaise += paidPaise;
    c.outstandingPaise += outstandingPaise;
    if (outstandingPaise > 0) {
      if (bucket === '0-30') c.bucket0_30 += outstandingPaise;
      else if (bucket === '31-60') c.bucket31_60 += outstandingPaise;
      else if (bucket === '61-90') c.bucket61_90 += outstandingPaise;
      else c.bucket90Plus += outstandingPaise;
    }
  }

  const customers = Array.from(customerMap.values()).sort(
    (a, b) => b.outstandingPaise - a.outstandingPaise
  );

  const totalOutstandingPaise = customers.reduce(
    (s, c) => s + c.outstandingPaise,
    0
  );

  return {
    asOfDate: asOf,
    totalOutstandingPaise,
    invoices: invoiceList,
    customers,
  };
}

module.exports = {
  getAgeBucket,
  recordPayment,
  getReceivables,
};
