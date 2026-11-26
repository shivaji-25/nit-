const Payment = require('../models/Payment');
const paymentService = require('../services/paymentService');
const mongoose = require('mongoose');
const { AppError, asyncHandler } = require('../utils/errors');
const { dateRangeFilter, parseDate } = require('../utils/dateRange');

const list = asyncHandler(async (req, res) => {
  const filter = dateRangeFilter(req.query.from, req.query.to);
  if (req.query.customer) {
    if (!mongoose.isValidObjectId(req.query.customer)) {
      throw new AppError('Invalid customer ID', 400);
    }
    filter.customer = req.query.customer;
  }
  if (req.query.invoice) {
    if (!mongoose.isValidObjectId(req.query.invoice)) {
      throw new AppError('Invalid invoice ID', 400);
    }
    filter.invoice = req.query.invoice;
  }
  const payments = await Payment.find(filter)
    .populate('customer', 'name customerType state')
    .populate('invoice', 'invoiceNo grandTotalPaise date')
    .populate('createdBy', 'name')
    .sort({ date: -1, createdAt: -1 });
  res.json({ payments });
});

const create = asyncHandler(async (req, res) => {
  const payment = await paymentService.recordPayment(req.body, req.user._id);
  res.status(201).json({ payment });
});

const receivables = asyncHandler(async (req, res) => {
  const data = await paymentService.getReceivables(
    req.query.asOfDate
      ? parseDate(req.query.asOfDate, 'asOfDate', true)
      : new Date()
  );
  res.json(data);
});

module.exports = { list, create, receivables };
