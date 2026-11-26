const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true },
    companyName: {
      type: String,
      default: 'Kaveri Traditional Snacks Pvt Ltd',
      trim: true,
    },
    factoryState: { type: String, default: 'Tamil Nadu', trim: true },
    factoryGstin: { type: String, default: '33AAACK1234A1Z5', trim: true },
    factoryAddress: {
      type: String,
      default: '42 Industrial Estate, Erode, Tamil Nadu - 638001',
      trim: true,
    },
    companyPhone: { type: String, default: '', trim: true },
    companyEmail: { type: String, default: '', trim: true, lowercase: true },
    invoiceFooter: {
      type: String,
      default: 'Thank you for your business.',
      trim: true,
      maxlength: 500,
    },
    varianceTolerancePct: { type: Number, default: 3, min: 0 },
  },
  { timestamps: true }
);

settingsSchema.statics.getSingleton = async function (session = null) {
  let doc = await this.findOne({ key: 'global' }).session(session);
  if (!doc) {
    const created = await this.create([{ key: 'global' }], { session });
    doc = created[0];
  }
  return doc;
};

module.exports = mongoose.model('Settings', settingsSchema);
