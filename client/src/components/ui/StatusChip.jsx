import React from 'react';

const STYLES = {
  submitted: 'bg-gray-100 text-gray-700 border-gray-200',
  approved: 'bg-blue-50 text-blue-700 border-blue-200',
  invoiced: 'bg-purple-50 text-purple-700 border-purple-200',
  dispatched: 'bg-emerald-50 text-status-ok border-emerald-200',
  rejected: 'bg-red-50 text-status-flag border-red-200',
  cancelled: 'bg-red-50 text-status-flag border-red-200',
  issued: 'bg-purple-50 text-purple-700 border-purple-200',
  pending_sync: 'bg-amber-50 text-status-warn border-amber-200',
  sufficient: 'bg-emerald-50 text-status-ok border-emerald-200',
  shortage: 'bg-red-50 text-status-flag border-red-200',
  // Payment statuses
  paid: 'bg-emerald-50 text-status-ok border-emerald-200',
  unpaid: 'bg-red-50 text-status-flag border-red-200',
  partial: 'bg-amber-50 text-status-warn border-amber-200',
};

export default function StatusChip({ status, label }) {
  const key = String(status || '').toLowerCase();
  const cls = STYLES[key] || 'bg-gray-100 text-gray-700 border-gray-200';
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${cls}`}
    >
      {label || String(status || '').replace(/_/g, ' ')}
    </span>
  );
}
