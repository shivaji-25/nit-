const mongoose = require('mongoose');

const priceListSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
    },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'pricePaise must be an integer in paise',
      },
    },
  },
  { timestamps: true }
);

priceListSchema.index({ product: 1, customer: 1 }, { unique: true });

module.exports = mongoose.model('PriceList', priceListSchema);
