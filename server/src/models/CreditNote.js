const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const creditNoteSchema = new mongoose.Schema(
  {
    creditNoteNo: { type: String, required: true, unique: true },
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      required: true,
      unique: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
    },
    date: { type: Date, default: Date.now, required: true },
    reason: { type: String, required: true, trim: true },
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
    stockReturned: { type: Boolean, default: false },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CreditNote', creditNoteSchema);
