const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const purchaseLineSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: 'lines.itemRefModel',
    },
    itemType: {
      type: String,
      enum: ['raw', 'packaging'],
      required: true,
    },
    itemRefModel: {
      type: String,
      enum: ['RawMaterial', 'PackagingItem'],
      required: true,
    },
    qty: { type: Number, required: true, min: 0.0001 },
    unit: { type: String, required: true },
    batchNo: { type: String, trim: true, default: '' },
    expiry: { type: Date, default: null },
    ratePaise: { type: Number, required: true, min: 0, validate: integerValidator },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    purchaseNo: { type: String, required: true, unique: true },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
    },
    date: { type: Date, default: Date.now, required: true, index: true },
    invoiceRef: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, maxlength: 1000, default: '' },
    lines: {
      type: [purchaseLineSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Purchase must have at least one line',
      },
    },
    totalPaise: { type: Number, required: true, min: 0, validate: integerValidator },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Purchase', purchaseSchema);
