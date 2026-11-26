const mongoose = require('mongoose');

const ITEM_TYPE_TO_MODEL = {
  raw: 'RawMaterial',
  packaging: 'PackagingItem',
  finished: 'Product',
};

const MOVEMENT_TYPES = [
  'opening',
  'purchase',
  'production_issue',
  'production_output',
  'production_wastage',
  'dispatch',
  'return',
  'adjustment',
];

const stockMovementSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: 'itemRefModel',
      index: true,
    },
    itemType: {
      type: String,
      enum: ['raw', 'packaging', 'finished'],
      required: true,
    },
    itemRefModel: {
      type: String,
      enum: ['RawMaterial', 'PackagingItem', 'Product'],
      required: true,
    },
    qtyIn: { type: Number, default: 0, min: 0 },
    qtyOut: { type: Number, default: 0, min: 0 },
    unit: { type: String, required: true },
    originalQty: { type: Number },
    originalUnit: { type: String },
    valueInPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'valueInPaise must be integer paise',
      },
    },
    valueOutPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'valueOutPaise must be integer paise',
      },
    },
    movementType: {
      type: String,
      enum: MOVEMENT_TYPES,
      required: true,
      index: true,
    },
    sourceDocType: { type: String, required: true, trim: true },
    sourceDocId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    date: { type: Date, default: Date.now, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    batchNo: { type: String, default: '' },
    expiry: { type: Date, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

stockMovementSchema.index({ item: 1, date: 1, createdAt: 1 });

module.exports = {
  StockMovement: mongoose.model('StockMovement', stockMovementSchema),
  ITEM_TYPE_TO_MODEL,
  MOVEMENT_TYPES,
};
