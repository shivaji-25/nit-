import React from 'react';

export default function RoleShellPlaceholder({ title, subtitle }) {
  return (
    <div className="card p-6">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mt-1 text-sm text-muted">{subtitle}</p>
    </div>
  );
}
