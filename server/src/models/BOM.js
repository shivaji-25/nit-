const mongoose = require('mongoose');

const { ITEM_TYPE_TO_MODEL } = require('./StockMovement');

const bomLineSchema = new mongoose.Schema(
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
    qtyPerBatch: { type: Number, required: true, min: 0.0001 },
    unit: {
      type: String,
      enum: ['kg', 'g', 'litre', 'ml', 'piece', 'packet', 'carton'],
      required: true,
    },
  },
  { _id: false }
);

const bomSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    // Pack-size-independent bulk batch yield (e.g. 40 kg => 200 x 200 g or 80 x 500 g)
    batchOutputWeight: { type: Number, required: true, min: 0.001 },
    batchOutputUnit: {
      type: String,
      enum: ['kg', 'g', 'litre', 'ml', 'piece'],
      default: 'kg',
    },
    batchOutputPackets: { type: Number, default: null, min: 0.001 },
    lines: {
      type: [bomLineSchema],
      default: [],
      validate: {
        validator: (lines) => lines.length > 0,
        message: 'At least one ingredient line is required',
      },
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

bomSchema.pre('validate', function (next) {
  for (const line of this.lines || []) {
    if (!line.itemRefModel && line.itemType) {
      line.itemRefModel = ITEM_TYPE_TO_MODEL[line.itemType];
    }
  }
  next();
});

module.exports = mongoose.model('BOM', bomSchema);
