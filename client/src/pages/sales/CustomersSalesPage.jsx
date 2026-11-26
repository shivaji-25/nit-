import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { formatPaise } from '../../utils/format';

export default function CustomersSalesPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/orders/customer-summary')
      .then((res) => setItems(res.items || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  const maxTotal = Math.max(1, ...items.map((i) => i.totalPaise || 0));

  if (loading) return <div className="card">Loading customer summary...</div>;

  return (
    <div className="space-y-3">
      <h1 className="text-lg font-bold text-ink">Customer-wise Sales</h1>
      {items.length === 0 ? (
        <div className="card py-8 text-center text-sm text-muted">
          No customer orders recorded yet.
        </div>
      ) : (
        items.map((c) => {
          const pct = Math.round(((c.totalPaise || 0) / maxTotal) * 100);
          return (
            <div key={c.customerId} className="card space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-ink">{c.customerName}</div>
                  <div className="text-xs text-muted capitalize">
                    {c.customerType} &middot; {c.state} &middot; {c.orderCount} orders
                  </div>
                </div>
                <div className="text-sm font-bold text-primary">
                  {formatPaise(c.totalPaise)}
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
