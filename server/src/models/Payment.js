const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const paymentSchema = new mongoose.Schema(
  {
    paymentNo: { type: String, required: true, unique: true },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      required: true,
      index: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: integerValidator,
    },
    mode: {
      type: String,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque'],
      required: true,
    },
    referenceNo: { type: String, trim: true, default: '', maxlength: 120 },
    date: { type: Date, default: Date.now, required: true, index: true },
    notes: { type: String, trim: true, default: '', maxlength: 1000 },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payment', paymentSchema);
