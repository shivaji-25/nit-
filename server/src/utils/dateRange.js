const { AppError } = require('./errors');

function parseDate(value, field, endOfDay = false) {
  if (
    !(value instanceof Date) &&
    (typeof value !== 'string' || !value.trim())
  ) {
    throw new AppError(`${field} must be a valid date`, 400);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`${field} must be a valid date`, 400);
  }
  if (endOfDay && typeof value === 'string' && value.length <= 10) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}

function dateRangeFilter(from, to) {
  if (!from && !to) return {};
  const date = {};
  if (from) date.$gte = parseDate(from, 'from');
  if (to) date.$lte = parseDate(to, 'to', true);
  if (date.$gte && date.$lte && date.$gte > date.$lte) {
    throw new AppError('from must be on or before to', 400);
  }
  return { date };
}

module.exports = { parseDate, dateRangeFilter };
