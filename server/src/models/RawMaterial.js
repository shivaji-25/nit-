const mongoose = require('mongoose');

const rawMaterialSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    baseUnit: {
      type: String,
      enum: ['kg', 'g', 'litre', 'ml', 'piece'],
      required: true,
    },
    reorderLevel: { type: Number, default: 0, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RawMaterial', rawMaterialSchema);
