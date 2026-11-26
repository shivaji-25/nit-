const mongoose = require('mongoose');

const packagingItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    baseUnit: {
      type: String,
      enum: ['piece', 'packet', 'carton', 'kg', 'g'],
      required: true,
      default: 'piece',
    },
    reorderLevel: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PackagingItem', packagingItemSchema);
