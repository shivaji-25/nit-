const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const orderLineSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unit: {
      type: String,
      enum: ['packet', 'carton'],
      default: 'packet',
    },
    qtyPackets: { type: Number, required: true, min: 1 },
    pricePaise: { type: Number, required: true, min: 0, validate: integerValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNo: { type: String, required: true, unique: true },
    clientOrderId: { type: String, unique: true, sparse: true },
    salesman: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    date: { type: Date, default: Date.now, required: true },
    lines: {
      type: [orderLineSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must have at least one line',
      },
    },
    totalPaise: { type: Number, required: true, min: 0, validate: integerValidator },
    status: {
      type: String,
      enum: ['submitted', 'approved', 'rejected', 'invoiced', 'dispatched'],
      default: 'submitted',
      index: true,
    },
    rejectionReason: { type: String, default: '' },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: { type: Date, default: null },
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);
