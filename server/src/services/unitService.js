const Decimal = require('decimal.js');
const { AppError } = require('../utils/errors');

const UNIT_ALIASES = {
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  g: 'g',
  gm: 'g',
  gram: 'g',
  grams: 'g',
  litre: 'litre',
  liter: 'litre',
  litres: 'litre',
  liters: 'litre',
  l: 'litre',
  ml: 'ml',
  millilitre: 'ml',
  milliliter: 'ml',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  packet: 'packet',
  packets: 'packet',
  pkt: 'packet',
  pkts: 'packet',
  pouch: 'packet',
  carton: 'carton',
  cartons: 'carton',
  ctn: 'carton',
  box: 'carton',
};

// Each unit maps to { family, factorToBase }
const UNIT_SPECS = {
  kg: { family: 'mass', factor: new Decimal(1000) }, // base: g
  g: { family: 'mass', factor: new Decimal(1) },
  litre: { family: 'volume', factor: new Decimal(1000) }, // base: ml
  ml: { family: 'volume', factor: new Decimal(1) },
  piece: { family: 'piece', factor: new Decimal(1) },
  packet: { family: 'pack', factor: new Decimal(1) }, // base: packet
  carton: { family: 'pack', factor: new Decimal(20) }, // 1 carton = 20 packets
};

const CANONICAL_UNITS = Object.keys(UNIT_SPECS);

function normalizeUnit(unit) {
  if (!unit || typeof unit !== 'string') {
    throw new AppError(`Invalid unit: ${unit}`, 400);
  }
  const normalized = UNIT_ALIASES[unit.trim().toLowerCase()];
  if (!normalized || !UNIT_SPECS[normalized]) {
    throw new AppError(`Unsupported unit: ${unit}`, 400);
  }
  return normalized;
}

function areCompatible(from, to) {
  const f = normalizeUnit(from);
  const t = normalizeUnit(to);
  return UNIT_SPECS[f].family === UNIT_SPECS[t].family;
}

/**
 * Convert quantity between compatible units using exact decimal.js arithmetic.
 * Returns a plain JS Number (or Decimal when asDecimal=true).
 */
function convert(qty, from, to, { asDecimal = false } = {}) {
  const fromUnit = normalizeUnit(from);
  const toUnit = normalizeUnit(to);

  if (qty === null || qty === undefined || qty === '' || Number.isNaN(Number(qty))) {
    throw new AppError(`Invalid quantity: ${qty}`, 400);
  }

  const fromSpec = UNIT_SPECS[fromUnit];
  const toSpec = UNIT_SPECS[toUnit];

  if (fromSpec.family !== toSpec.family) {
    throw new AppError(
      `Incompatible units: cannot convert '${fromUnit}' (${fromSpec.family}) to '${toUnit}' (${toSpec.family})`,
      400
    );
  }

  const decQty = new Decimal(qty);
  if (fromUnit === toUnit) {
    return asDecimal ? decQty : decQty.toNumber();
  }

  const result = decQty.mul(fromSpec.factor).div(toSpec.factor);
  return asDecimal ? result : result.toNumber();
}

module.exports = {
  CANONICAL_UNITS,
  UNIT_SPECS,
  normalizeUnit,
  areCompatible,
  convert,
};
