const mongoose = require('mongoose');

const integerValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be integer paise',
};

const wholeCountValidator = {
  validator: Number.isInteger,
  message: '{PATH} must be a whole-number count',
};

const issuedMaterialSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      refPath: 'issuedMaterials.itemRefModel',
    },
    itemType: { type: String, enum: ['raw', 'packaging'], required: true },
    itemRefModel: {
      type: String,
      enum: ['RawMaterial', 'PackagingItem'],
      required: true,
    },
    name: { type: String, default: '' },
    plannedQty: { type: Number, required: true, min: 0 },
    actualQty: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true },
    costPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    variancePct: { type: Number, default: 0 },
    flagged: { type: Boolean, default: false },
  },
  { _id: false }
);

const damagedItemSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PackagingItem',
      required: true,
    },
    name: { type: String, default: '' },
    qty: {
      type: Number,
      required: true,
      min: 0,
      validate: wholeCountValidator,
    },
    unit: { type: String, default: 'piece' },
    costPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
  },
  { _id: false }
);

const productionRunSchema = new mongoose.Schema(
  {
    runNo: { type: String, required: true, unique: true },
    date: { type: Date, default: Date.now, required: true, index: true },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    bom: { type: mongoose.Schema.Types.ObjectId, ref: 'BOM', required: true },
    batches: { type: Number, required: true, min: 0.01 },
    issuedMaterials: { type: [issuedMaterialSchema], default: [] },
    expectedOutput: {
      type: Number,
      required: true,
      min: 1,
      validate: wholeCountValidator,
    },
    actualGoodOutput: {
      type: Number,
      required: true,
      min: 0,
      validate: wholeCountValidator,
    },
    yieldVariancePct: { type: Number, default: 0 },
    yieldFlagged: { type: Boolean, default: false },
    damagedItems: { type: [damagedItemSchema], default: [] },
    cartonsUsed: {
      type: Number,
      default: 0,
      min: 0,
      validate: wholeCountValidator,
    },
    pouchesGoodCostPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    cartonsCostPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    labourPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    powerGasPaise: { type: Number, default: 0, min: 0, validate: integerValidator },
    materialCostPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    totalCostPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    costPerPacketPaise: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    tolerancePctUsed: { type: Number, default: 3 },
    hasAlerts: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['completed', 'draft'],
      default: 'completed',
    },
    notes: { type: String, default: '', maxlength: 1000 },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ProductionRun', productionRunSchema);
