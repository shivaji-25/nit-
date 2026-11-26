import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import StatusChip from '../../components/ui/StatusChip';
import { formatDate, formatPaise } from '../../utils/format';
import { getOutboxOrders, syncOutbox } from '../../utils/offlineStore';

export default function MyOrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [expandedId, setExpandedId] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const queued = await getOutboxOrders();
      setPending(queued);
      if (navigator.onLine) {
        const res = await api.get('/orders');
        setOrders(res.orders || []);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
    const onOnline = async () => {
      const res = await syncOutbox();
      if (res.synced > 0) {
        toast.success(`Synced ${res.synced} offline order(s)`);
        loadAll();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [loadAll, toast]);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await syncOutbox();
      toast.success(`Synced ${res.synced} order(s)`);
      await loadAll();
    } finally {
      setSyncing(false);
    }
  };

  if (loading) return <div className="card">Loading orders...</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-ink">My Orders</h1>
        {pending.length > 0 && navigator.onLine && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        )}
      </div>

      {pending.map((p) => (
        <div key={p.clientOrderId} className="card border-amber-200 bg-amber-50/40 space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-bold text-ink">Offline Order</div>
              <div className="text-xs text-muted">
                {p.customerName} &middot; {formatDate(p.date)}
              </div>
            </div>
            <div className="text-right space-y-1">
              <StatusChip status="pending_sync" label="Pending sync" />
              <div className="text-sm font-bold">{formatPaise(p.totalPaise)}</div>
            </div>
          </div>
        </div>
      ))}

      {orders.length === 0 && pending.length === 0 ? (
        <div className="card text-center text-sm text-muted py-8">No orders yet.</div>
      ) : (
        orders.map((o) => {
          const open = expandedId === o._id;
          return (
            <div
              key={o._id}
              onClick={() => setExpandedId(open ? null : o._id)}
              className="card cursor-pointer space-y-2"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-ink">{o.orderNo}</div>
                  <div className="text-xs text-muted">
                    {o.customer?.name} &middot; {formatDate(o.date)}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <StatusChip status={o.status} />
                  <div className="text-sm font-bold">{formatPaise(o.totalPaise)}</div>
                </div>
              </div>

              {open && (
                <div className="border-t border-gray-100 pt-2 text-xs space-y-1">
                  {(o.lines || []).map((l, idx) => (
                    <div key={idx} className="flex justify-between">
                      <span>
                        {l.productName || l.product?.name} &times; {l.qtyPackets} pkts
                      </span>
                      <span className="font-medium">{formatPaise(l.lineTotalPaise)}</span>
                    </div>
                  ))}
                  {o.rejectionReason && (
                    <div className="text-status-flag pt-1">Reason: {o.rejectionReason}</div>
                  )}
                  {o.invoice?.invoiceNo && (
                    <div className="text-primary pt-1">Invoice: {o.invoice.invoiceNo}</div>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
