const Settings = require('../models/Settings');
const { asyncHandler, AppError } = require('../utils/errors');

const getSettings = asyncHandler(async (_req, res) => {
  const settings = await Settings.getSingleton();
  res.json({ settings });
});

const updateSettings = asyncHandler(async (req, res) => {
  const {
    companyName,
    factoryState,
    factoryGstin,
    factoryAddress,
    companyPhone,
    companyEmail,
    invoiceFooter,
    varianceTolerancePct,
  } = req.body || {};

  for (const [field, value] of Object.entries({
    companyName,
    factoryState,
    factoryGstin,
    factoryAddress,
    companyPhone,
    companyEmail,
    invoiceFooter,
  })) {
    if (value !== undefined && typeof value !== 'string') {
      throw new AppError(`${field} must be a string`, 400);
    }
  }
  if (
    companyEmail !== undefined &&
    companyEmail.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail.trim())
  ) {
    throw new AppError('companyEmail must be a valid email address', 400);
  }
  if (invoiceFooter !== undefined && invoiceFooter.length > 500) {
    throw new AppError('invoiceFooter must be 500 characters or fewer', 400);
  }
  if (
    varianceTolerancePct !== undefined &&
    (Number.isNaN(Number(varianceTolerancePct)) || Number(varianceTolerancePct) < 0)
  ) {
    throw new AppError('varianceTolerancePct must be a non-negative number', 400);
  }

  const settings = await Settings.getSingleton();
  if (companyName !== undefined) settings.companyName = companyName;
  if (factoryState !== undefined) settings.factoryState = factoryState;
  if (factoryGstin !== undefined) settings.factoryGstin = factoryGstin;
  if (factoryAddress !== undefined) settings.factoryAddress = factoryAddress;
  if (companyPhone !== undefined) settings.companyPhone = companyPhone;
  if (companyEmail !== undefined) settings.companyEmail = companyEmail.trim().toLowerCase();
  if (invoiceFooter !== undefined) settings.invoiceFooter = invoiceFooter;
  if (varianceTolerancePct !== undefined) {
    settings.varianceTolerancePct = Number(varianceTolerancePct);
  }
  await settings.save();
  res.json({ settings });
});

module.exports = { getSettings, updateSettings };
