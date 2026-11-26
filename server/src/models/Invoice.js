const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const invoiceLineSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, required: true },
    hsn: { type: String, required: true },
    qtyPackets: { type: Number, required: true, min: 1 },
    ratePaise: { type: Number, required: true, min: 0, validate: integerValidator },
    gstRate: { type: Number, required: true, min: 0 },
    taxablePaise: { type: Number, required: true, min: 0, validate: integerValidator },
    cgstPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    sgstPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    igstPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNo: { type: String, required: true, unique: true },
    financialYear: { type: String, required: true },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      unique: true,
      sparse: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    customerName: { type: String, required: true },
    customerGstin: { type: String, default: '' },
    customerState: { type: String, required: true },
    customerAddress: { type: String, default: '' },
    placeOfSupply: { type: String, required: true },
    factoryState: { type: String, required: true },
    factoryGstin: { type: String, default: '' },
    taxType: {
      type: String,
      enum: ['CGST_SGST', 'IGST'],
      required: true,
    },
    date: { type: Date, default: Date.now, required: true, index: true },
    lines: { type: [invoiceLineSchema], required: true },
    taxableTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    cgstTotalPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    sgstTotalPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    igstTotalPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    status: {
      type: String,
      enum: ['issued', 'dispatched', 'cancelled'],
      default: 'issued',
      index: true,
    },
    dispatchedAt: { type: Date, default: null },
    dispatchedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    creditNote: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CreditNote',
      default: null,
    },
    paidAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    outstandingPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partial', 'paid'],
      default: 'unpaid',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

// Add virtual for payments
invoiceSchema.virtual('payments', {
  ref: 'Payment',
  localField: '_id',
  foreignField: 'invoice',
});

module.exports = mongoose.model('Invoice', invoiceSchema);
