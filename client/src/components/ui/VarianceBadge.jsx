import React from 'react';

export default function VarianceBadge({ variancePct, flagged }) {
  const num = Number(variancePct || 0);
  const signed = `${num > 0 ? '+' : ''}${num.toFixed(1)}%`;
  const cls = flagged
    ? 'bg-red-50 text-status-flag border-red-200'
    : 'bg-emerald-50 text-status-ok border-emerald-200';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      {signed} {flagged ? 'Flagged' : 'OK'}
    </span>
  );
}
