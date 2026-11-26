import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDate, formatPaise, rupeesToPaise } from '../../utils/format';

const STATUS_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'submitted', label: 'Pending Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'invoiced', label: 'Invoiced' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'rejected', label: 'Rejected' },
];

export default function OrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [editLines, setEditLines] = useState([]);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/orders');
      setOrders(res.orders || []);
      if (selected) {
        const refreshed = (res.orders || []).find((o) => o._id === selected._id);
        if (refreshed) {
          setSelected(refreshed);
          setEditLines(
            refreshed.lines.map((l) => ({
              product: l.product?._id || l.product,
              productName: l.productName || l.product?.name,
              qty: l.qtyPackets,
              priceRupees: String((l.pricePaise || 0) / 100),
              availablePackets: l.availablePackets,
              shortagePackets: l.shortagePackets,
            }))
          );
        }
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast, selected?._id]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const selectOrder = (row) => {
    setSelected(row);
    setRejectReason('');
    setEditLines(
      (row.lines || []).map((l) => ({
        product: l.product?._id || l.product,
        productName: l.productName || l.product?.name,
        qty: l.qtyPackets,
        priceRupees: String((l.pricePaise || 0) / 100),
        availablePackets: l.availablePackets,
        shortagePackets: l.shortagePackets,
      }))
    );
  };

  const handleSaveEdits = async () => {
    for (let i = 0; i < editLines.length; i++) {
      const l = editLines[i];
      if (!(Number(l.qty) > 0)) {
        toast.error(`Line #${i + 1} (${l.productName}): Quantity must be greater than zero`);
        return;
      }
      if (!(Number(l.priceRupees) >= 0)) {
        toast.error(`Line #${i + 1} (${l.productName}): Price must be a valid non-negative number`);
        return;
      }
    }

    setBusy(true);
    try {
      const res = await api.put(`/orders/${selected._id}`, {
        lines: editLines.map((l) => ({
          product: l.product,
          qty: Number(l.qty),
          unit: 'packet',
          pricePaise: rupeesToPaise(l.priceRupees),
        })),
      });
      toast.success('Order lines updated');
      selectOrder(res.order);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/orders/${selected._id}/approve`, {});
      toast.success(`Approved ${res.order.orderNo}`);
      selectOrder(res.order);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      toast.error('Enter rejection reason');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/orders/${selected._id}/reject`, {
        reason: rejectReason.trim(),
      });
      toast.success(`Rejected ${res.order.orderNo}`);
      selectOrder(res.order);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRaiseInvoice = async () => {
    setBusy(true);
    try {
      const res = await api.post('/invoices', { orderId: selected._id });
      toast.success(`Raised GST Invoice ${res.invoice.invoiceNo}`);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const countsByStatus = useMemo(() => {
    const counts = { all: orders.length };
    for (const o of orders) {
      counts[o.status] = (counts[o.status] || 0) + 1;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const columns = [
    { key: 'orderNo', header: 'Order #', accessor: 'orderNo', sortable: true },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => formatDate(r.date),
    },
    {
      key: 'customer',
      header: 'Customer',
      searchValue: (r) => `${r.customer?.name} ${r.customer?.state}`,
      render: (r) => (
        <div>
          <div className="font-medium text-ink">{r.customer?.name}</div>
          <div className="text-xs text-muted">
            {r.customer?.state} ({r.taxTypePreview === 'IGST' ? 'IGST' : 'CGST+SGST'})
          </div>
        </div>
      ),
    },
    {
      key: 'salesman',
      header: 'Salesman',
      searchValue: (r) => r.salesman?.name,
      render: (r) => r.salesman?.name || '-',
    },
    {
      key: 'stock',
      header: 'Stock Check',
      searchValue: (r) => r.stockLabel,
      render: (r) => <StatusChip status={r.stockStatus} label={r.stockLabel} />,
    },
    {
      key: 'total',
      header: 'Pre-Tax Total',
      sortable: true,
      sortValue: (r) => r.totalPaise,
      render: (r) => <span className="font-semibold text-ink">{formatPaise(r.totalPaise)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      searchValue: (r) => r.status,
      render: (r) => <StatusChip status={r.status} />,
    },
  ];

  const editOrderTotalPaise = useMemo(() => {
    return editLines.reduce((sum, l) => {
      const qty = Number(l.qty) || 0;
      const rate = rupeesToPaise(l.priceRupees);
      return sum + qty * rate;
    }, 0);
  }, [editLines]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Incoming Orders Verification</h1>
        <p className="text-sm text-muted">
          Check finished goods availability, adjust quantities/prices, approve or reject, and raise GST invoices.
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => {
          const count = countsByStatus[f.key] || 0;
          const active = statusFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-primary text-white shadow-sm'
                  : 'bg-white text-muted hover:bg-gray-100 border border-gray-200'
              }`}
            >
              {f.label} ({count})
            </button>
          );
        })}
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          data={filteredOrders}
          loading={loading}
          onRowClick={selectOrder}
          searchPlaceholder="Search order #, customer, or salesman..."
        />
      </div>

      {selected && (
        <div className="card space-y-4 border-primary/25">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-ink">
                  {selected.orderNo} &middot; {selected.customer?.name}
                </h2>
                {selected.invoice && (
                  <span className="rounded bg-primary-light px-2 py-0.5 text-xs font-semibold text-primary">
                    Invoice: {selected.invoice?.invoiceNo || selected.invoice}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted">
                State: {selected.customer?.state} &middot; Tax Rule:{' '}
                {selected.taxTypePreview === 'IGST'
                  ? 'IGST (Inter-state 5%)'
                  : 'CGST + SGST (Intra-state 2.5% + 2.5%)'}{' '}
                &middot; Salesman: {selected.salesman?.name || '-'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusChip status={selected.stockStatus} label={selected.stockLabel} />
              <StatusChip status={selected.status} />
            </div>
          </div>

          {selected.shortagePackets > 0 && selected.status === 'submitted' && (
            <div className="rounded-input border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-status-flag">
              {selected.stockLabel}. Adjust the ordered quantity below to match available stock, or produce more finished goods before approving.
            </div>
          )}

          {selected.rejectionReason && (
            <div className="rounded-input border border-red-200 bg-red-50 px-4 py-3 text-sm text-status-flag">
              <span className="font-bold">Rejection Reason:</span> {selected.rejectionReason}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 text-left">Product</th>
                  <th className="px-3 py-2 text-right">Available Stock</th>
                  <th className="px-3 py-2 text-right">Ordered (Packets)</th>
                  <th className="px-3 py-2 text-right">Rate (Rs / Packet)</th>
                  <th className="px-3 py-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {editLines.map((l, idx) => {
                  const lineTotalPaise = (Number(l.qty) || 0) * rupeesToPaise(l.priceRupees);
                  const isEditable = ['submitted', 'approved'].includes(selected.status);
                  return (
                    <tr key={l.product} className="hover:bg-gray-50/50">
                      <td className="px-3 py-2 font-medium text-ink">{l.productName}</td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={
                            l.availablePackets < Number(l.qty)
                              ? 'font-bold text-status-flag'
                              : 'text-ink'
                          }
                        >
                          {l.availablePackets} pkts
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {isEditable ? (
                          <input
                            type="number"
                            min="1"
                            value={l.qty}
                            onChange={(e) =>
                              setEditLines(
                                editLines.map((row, i) =>
                                  i === idx ? { ...row, qty: e.target.value } : row
                                )
                              )
                            }
                            className="w-24 text-right"
                          />
                        ) : (
                          `${l.qty} pkts`
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {isEditable ? (
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={l.priceRupees}
                            onChange={(e) =>
                              setEditLines(
                                editLines.map((row, i) =>
                                  i === idx ? { ...row, priceRupees: e.target.value } : row
                                )
                              )
                            }
                            className="w-28 text-right"
                          />
                        ) : (
                          `Rs ${l.priceRupees}`
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-ink">
                        {formatPaise(lineTotalPaise)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-gray-200 bg-gray-50/70 font-semibold text-ink">
                <tr>
                  <td colSpan={2} className="px-3 py-2">
                    Total
                  </td>
                  <td className="px-3 py-2 text-right">
                    {editLines.reduce((sum, l) => sum + (Number(l.qty) || 0), 0)} pkts
                  </td>
                  <td className="px-3 py-2 text-right text-xs text-muted">Pre-Tax</td>
                  <td className="px-3 py-2 text-right text-base text-primary">
                    {formatPaise(editOrderTotalPaise)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {selected.notes && (
            <div className="text-xs text-muted">
              <span className="font-semibold text-ink">Notes:</span> {selected.notes}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
            {selected.status === 'submitted' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Rejection reason (if rejecting)"
                  className="w-60 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReject}
                  className="btn-danger"
                >
                  Reject Order
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {['submitted', 'approved'].includes(selected.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveEdits}
                  className="btn-secondary"
                >
                  Save Qty / Price
                </button>
              )}
              {selected.status === 'submitted' && (
                <button
                  type="button"
                  disabled={busy || selected.shortagePackets > 0}
                  onClick={handleApprove}
                  className="btn-primary"
                  title={
                    selected.shortagePackets > 0
                      ? 'Cannot approve: stock shortage. Adjust quantity or produce more finished goods.'
                      : 'Approve order'
                  }
                >
                  Approve Order
                </button>
              )}
              {selected.status === 'approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRaiseInvoice}
                  className="btn-primary"
                >
                  Raise GST Invoice
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
