const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be an integer in paise (never float)',
};

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    sku: { type: String, trim: true, default: '' },
    packSize: { type: Number, required: true, min: 0.001 },
    unit: {
      type: String,
      enum: ['g', 'kg', 'ml', 'litre', 'piece'],
      required: true,
    },
    hsn: { type: String, required: true, trim: true },
    gstRate: { type: Number, required: true, min: 0, max: 28 },
    sellingPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    // Pack-size-independent recipe reference (Rule 8)
    bom: { type: mongoose.Schema.Types.ObjectId, ref: 'BOM', default: null },
    pouchItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PackagingItem',
      default: null,
    },
    cartonItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PackagingItem',
      default: null,
    },
    packetsPerCarton: { type: Number, default: 20, min: 1 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Product', productSchema);
