const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const CreditNote = require('../models/CreditNote');
const Settings = require('../models/Settings');
const invoiceService = require('../services/invoiceService');
const { buildInvoicePdf, buildCreditNotePdf } = require('../services/pdfService');
const { AppError, asyncHandler } = require('../utils/errors');
const { dateRangeFilter, parseDate } = require('../utils/dateRange');

function assertInvoiceId(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError('Invalid invoice ID', 400);
  }
}

const list = asyncHandler(async (req, res) => {
  const filter = dateRangeFilter(req.query.from, req.query.to);
  if (req.query.status) {
    if (!['issued', 'dispatched', 'cancelled'].includes(req.query.status)) {
      throw new AppError('Invalid invoice status filter', 400);
    }
    filter.status = req.query.status;
  }
  if (req.query.paymentStatus) {
    if (!['unpaid', 'partial', 'paid'].includes(req.query.paymentStatus)) {
      throw new AppError('Invalid payment status filter', 400);
    }
    filter.paymentStatus = req.query.paymentStatus;
  }
  if (req.query.customer) {
    if (!mongoose.isValidObjectId(req.query.customer)) {
      throw new AppError('Invalid customer ID', 400);
    }
    filter.customer = req.query.customer;
  }
  const invoices = await Invoice.find(filter)
    .populate('customer', 'name customerType state gstin phone')
    .populate('order', 'orderNo status')
    .populate('creditNote')
    .sort({ date: -1, createdAt: -1 });
  res.json({ invoices });
});

const getOne = asyncHandler(async (req, res) => {
  assertInvoiceId(req.params.id);
  const invoice = await Invoice.findById(req.params.id)
    .populate('customer', 'name customerType state gstin phone address')
    .populate('order', 'orderNo status')
    .populate('creditNote')
    .populate('createdBy', 'name');
  if (!invoice) throw new AppError('Invoice not found', 404);
  
  // Get payments for this invoice
  const Payment = require('../models/Payment');
  const payments = await Payment.find({ invoice: invoice._id })
    .populate('createdBy', 'name')
    .sort({ date: -1 });
  
  res.json({ invoice, payments });
});

const createFromOrder = asyncHandler(async (req, res) => {
  const { orderId, date } = req.body || {};
  if (!mongoose.isValidObjectId(orderId)) {
    throw new AppError('orderId must be a valid ID', 400);
  }
  const invoice = await invoiceService.createInvoiceFromOrder(
    orderId,
    req.user._id,
    { date: date ? parseDate(date, 'date') : new Date() }
  );
  res.status(201).json({ invoice });
});

const update = asyncHandler(async (req, res) => {
  assertInvoiceId(req.params.id);
  const invoice = await invoiceService.updateInvoice(
    req.params.id,
    req.body,
    req.user._id
  );
  res.json({ invoice });
});

const dispatch = asyncHandler(async (req, res) => {
  assertInvoiceId(req.params.id);
  const invoice = await invoiceService.dispatchInvoice(
    req.params.id,
    req.user._id,
    req.body || {}
  );
  res.json({ invoice });
});

const cancel = asyncHandler(async (req, res) => {
  assertInvoiceId(req.params.id);
  const invoice = await invoiceService.cancelInvoice(
    req.params.id,
    req.user._id,
    req.body || {}
  );
  res.json({ invoice });
});

const downloadPdf = asyncHandler(async (req, res) => {
  assertInvoiceId(req.params.id);
  const invoice = await Invoice.findById(req.params.id).populate('creditNote');
  if (!invoice) throw new AppError('Invoice not found', 404);
  const settings = await Settings.getSingleton();
  const pdfBuffer = await buildInvoicePdf(invoice, settings);

  const safeNo = invoice.invoiceNo.replace(/[^\w.-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Invoice_${safeNo}.pdf"`);
  res.send(pdfBuffer);
});

const listCreditNotes = asyncHandler(async (req, res) => {
  const filter = dateRangeFilter(req.query.from, req.query.to);
  const creditNotes = await CreditNote.find(filter)
    .populate('invoice', 'invoiceNo date grandTotalPaise')
    .populate('customer', 'name customerType state gstin')
    .populate('createdBy', 'name')
    .sort({ date: -1, createdAt: -1 });
  res.json({ creditNotes });
});

const downloadCreditNotePdf = asyncHandler(async (req, res) => {
  const cn = await CreditNote.findById(req.params.cnId)
    .populate('invoice', 'invoiceNo date factoryGstin factoryState customerName customerGstin customerState')
    .populate('customer', 'name gstin state');
  if (!cn) throw new AppError('Credit Note not found', 404);
  const settings = await Settings.getSingleton();
  const pdfBuffer = await buildCreditNotePdf(cn, settings);
  const safeNo = cn.creditNoteNo.replace(/[^\w.-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="CreditNote_${safeNo}.pdf"`);
  res.send(pdfBuffer);
});

module.exports = {
  list,
  getOne,
  createFromOrder,
  update,
  dispatch,
  cancel,
  downloadPdf,
  listCreditNotes,
  downloadCreditNotePdf,
};
