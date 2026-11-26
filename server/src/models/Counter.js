const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

function getFinancialYear(date = new Date()) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1..12
  if (month >= 4) {
    return `${year}-${String(year + 1).slice(-2)}`;
  }
  return `${year - 1}-${String(year).slice(-2)}`;
}

counterSchema.statics.nextNumber = async function (prefix, date = new Date(), session = null) {
  const fy = getFinancialYear(date);
  const key = `${prefix}_${fy}`;
  const doc = await this.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session }
  );
  const padded = String(doc.seq).padStart(4, '0');
  return prefix === 'invoice' ? `${fy}/${padded}` : `${prefix.toUpperCase()}-${fy}/${padded}`;
};

const Counter = mongoose.model('Counter', counterSchema);

module.exports = { Counter, getFinancialYear };
