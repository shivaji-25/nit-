export function formatPaise(paise) {
  const value = Number(paise || 0) / 100;
  return (
    'Rs ' +
    value.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function rupeesToPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function formatQty(qty, unit = '') {
  const num = Number(qty ?? 0);
  const formatted = Number.isInteger(num) ? String(num) : num.toFixed(3).replace(/\.?0+$/, '');
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatDate(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
