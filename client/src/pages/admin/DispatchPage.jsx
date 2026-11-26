import { useEffect, useState, useCallback, useMemo } from 'react';
import { Truck, Package, AlertTriangle, CheckCircle, Calendar, FileText, User, MapPin } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDate, formatPaise } from '../../utils/format';

const DISPATCH_FILTERS = [
  { key: 'all', label: 'All Invoices' },
  { key: 'issued', label: 'Ready to Dispatch' },
  { key: 'dispatched', label: 'Already Dispatched' },
];

export default function DispatchPage() {
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [stockSummary, setStockSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [dispatchDate, setDispatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('issued');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, stockRes] = await Promise.all([
        api.get('/invoices'),
        api.get('/stock/summary'),
      ]);
      
      const filtered = (invRes.invoices || []).filter((i) => i.status !== 'cancelled');
      setInvoices(filtered);
      setStockSummary(stockRes.items || []);
      
      // Refresh selected invoice if it exists
      if (selected) {
        const fresh = filtered.find((i) => i._id === selected._id);
        if (fresh) setSelected(fresh);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast, selected?._id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDispatch = async () => {
    if (!selected) return;
    
    setBusy(true);
    try {
      const res = await api.post(`/invoices/${selected._id}/dispatch`, {
        date: dispatchDate,
      });
      toast.success(`Dispatched ${res.invoice.invoiceNo} and updated finished goods stock`);
      setSelected(null);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Calculate stock availability for selected invoice
  const stockCheck = useMemo(() => {
    if (!selected) return null;
    
    const stockMap = new Map(
      stockSummary
        .filter((s) => s.itemType === 'finished')
        .map((s) => [String(s.item), s])
    );
    
    let canDispatch = true;
    let totalShortage = 0;
    
    const lineChecks = (selected.lines || []).map((line) => {
      const stock = stockMap.get(String(line.product)) || { closingQty: 0 };
      const available = stock.closingQty || 0;
      const required = line.qtyPackets;
      const shortage = Math.max(0, required - available);
      
      if (shortage > 0) {
        canDispatch = false;
        totalShortage += shortage;
      }
      
      return {
        productName: line.productName,
        required,
        available,
        shortage,
        hasStock: shortage === 0,
      };
    });
    
    return {
      canDispatch,
      totalShortage,
      lines: lineChecks,
    };
  }, [selected, stockSummary]);

  const countsByStatus = useMemo(() => {
    const counts = {
      all: invoices.length,
      issued: 0,
      dispatched: 0,
    };
    
    for (const inv of invoices) {
      if (inv.status === 'issued') counts.issued++;
      if (inv.status === 'dispatched') counts.dispatched++;
    }
    
    return counts;
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    if (statusFilter === 'all') return invoices;
    return invoices.filter((i) => i.status === statusFilter);
  }, [invoices, statusFilter]);

  const columns = [
    { 
      key: 'invoiceNo', 
      header: 'Invoice #', 
      accessor: 'invoiceNo', 
      sortable: true,
    },
    { 
      key: 'date', 
      header: 'Invoice Date', 
      sortable: true,
      sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => formatDate(r.date),
    },
    { 
      key: 'customer', 
      header: 'Customer', 
      accessor: 'customerName',
      sortable: true,
      render: (r) => (
        <div>
          <div className="font-medium text-ink">{r.customerName}</div>
          <div className="text-xs text-muted">{r.customerState}</div>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (r) => {
        const totalPackets = (r.lines || []).reduce((sum, l) => sum + l.qtyPackets, 0);
        const itemCount = (r.lines || []).length;
        return (
          <div className="text-sm">
            <div className="font-medium text-ink">{totalPackets} packets</div>
            <div className="text-xs text-muted">{itemCount} item{itemCount > 1 ? 's' : ''}</div>
          </div>
        );
      },
    },
    { 
      key: 'total', 
      header: 'Invoice Value', 
      sortable: true,
      sortValue: (r) => r.grandTotalPaise,
      render: (r) => <span className="font-semibold text-ink">{formatPaise(r.grandTotalPaise)}</span>,
    },
    { 
      key: 'status', 
      header: 'Status', 
      render: (r) => <StatusChip status={r.status} />,
    },
    {
      key: 'dispatchInfo',
      header: 'Dispatch Info',
      render: (r) =>
        r.status === 'dispatched' ? (
          <div className="text-xs text-muted">
            <div>{formatDate(r.dispatchedAt)}</div>
            <div className="text-status-ok">✓ Completed</div>
          </div>
        ) : (
          <span className="text-xs text-status-warn">Pending</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Dispatch Management</h1>
        <p className="text-sm text-muted">
          Confirm dispatch to update stock ledger and mark invoices as dispatched. Stock availability is checked automatically.
        </p>
      </div>

      {/* Status Filters */}
      <div className="flex flex-wrap gap-2">
        {DISPATCH_FILTERS.map((f) => {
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

      {/* Invoice List */}
      <div className="card">
        <DataTable
          columns={columns}
          data={filteredInvoices}
          loading={loading}
          onRowClick={(r) => {
            setSelected(r);
            setDispatchDate(new Date().toISOString().slice(0, 10));
          }}
          searchPlaceholder="Search invoice #, customer..."
        />
      </div>

      {/* Dispatch Detail View */}
      {selected && (
        <div className="card space-y-4 border-primary/25">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-ink flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                Invoice {selected.invoiceNo}
              </h2>
              <div className="flex flex-wrap gap-4 mt-1 text-xs text-muted">
                <div className="flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  <span>{selected.customerName}</span>
                </div>
                <div className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{selected.customerState}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Invoice Date: {formatDate(selected.date)}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusChip status={selected.status} />
              <div className="text-right">
                <div className="text-xs text-muted">Total Value</div>
                <div className="text-base font-bold text-ink">
                  {formatPaise(selected.grandTotalPaise)}
                </div>
              </div>
            </div>
          </div>

          {/* Stock Availability Check */}
          {selected.status === 'issued' && stockCheck && (
            <div
              className={`p-4 rounded-input border-2 ${
                stockCheck.canDispatch
                  ? 'bg-green-50 border-green-200'
                  : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {stockCheck.canDispatch ? (
                  <CheckCircle className="h-6 w-6 text-status-ok flex-shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-6 w-6 text-status-flag flex-shrink-0 mt-0.5" />
                )}
                <div className="flex-1">
                  <h3 className={`font-bold text-sm ${
                    stockCheck.canDispatch ? 'text-status-ok' : 'text-status-flag'
                  }`}>
                    {stockCheck.canDispatch
                      ? '✓ Stock Available - Ready to Dispatch'
                      : `⚠ Stock Shortage - Cannot Dispatch (${stockCheck.totalShortage} packets short)`}
                  </h3>
                  <p className="text-xs mt-1 text-muted">
                    {stockCheck.canDispatch
                      ? 'All items have sufficient stock. You can proceed with dispatch.'
                      : 'Some items have insufficient stock. Please produce more finished goods or adjust the invoice before dispatching.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Line Items with Stock Check */}
          <div>
            <h3 className="text-sm font-bold text-ink mb-2 flex items-center gap-2">
              <Package className="h-4 w-4" />
              Dispatch Items ({(selected.lines || []).length})
            </h3>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-gray-50 text-xs text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-right">Required Qty</th>
                    {selected.status === 'issued' && (
                      <>
                        <th className="px-3 py-2 text-right">Available Stock</th>
                        <th className="px-3 py-2 text-right">Shortage</th>
                        <th className="px-3 py-2 text-center">Status</th>
                      </>
                    )}
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(selected.lines || []).map((line, idx) => {
                    const lineCheck = stockCheck?.lines[idx];
                    return (
                      <tr key={idx} className={lineCheck && !lineCheck.hasStock ? 'bg-red-50' : ''}>
                        <td className="px-3 py-2 font-medium text-ink">{line.productName}</td>
                        <td className="px-3 py-2 text-right font-semibold">{line.qtyPackets} pkts</td>
                        {selected.status === 'issued' && lineCheck && (
                          <>
                            <td className={`px-3 py-2 text-right ${
                              lineCheck.hasStock ? 'text-status-ok' : 'text-status-flag'
                            }`}>
                              {lineCheck.available} pkts
                            </td>
                            <td className="px-3 py-2 text-right">
                              {lineCheck.shortage > 0 ? (
                                <span className="font-bold text-status-flag">
                                  {lineCheck.shortage} pkts
                                </span>
                              ) : (
                                <span className="text-muted">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {lineCheck.hasStock ? (
                                <CheckCircle className="h-4 w-4 text-status-ok mx-auto" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 text-status-flag mx-auto" />
                              )}
                            </td>
                          </>
                        )}
                        <td className="px-3 py-2 text-right">{formatPaise(line.ratePaise)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-ink">
                          {formatPaise(line.lineTotalPaise)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                  <tr>
                    <td className="px-3 py-2 font-bold text-ink">Total</td>
                    <td className="px-3 py-2 text-right font-bold text-ink">
                      {(selected.lines || []).reduce((sum, l) => sum + l.qtyPackets, 0)} pkts
                    </td>
                    {selected.status === 'issued' && (
                      <>
                        <td colSpan={3} className="px-3 py-2"></td>
                      </>
                    )}
                    <td className="px-3 py-2 text-right text-xs text-muted">Grand Total:</td>
                    <td className="px-3 py-2 text-right text-base font-bold text-primary">
                      {formatPaise(selected.grandTotalPaise)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Dispatch Action */}
          {selected.status === 'issued' ? (
            <div className="border-t border-gray-100 pt-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">
                    Dispatch Date *
                  </label>
                  <input
                    type="date"
                    value={dispatchDate}
                    onChange={(e) => setDispatchDate(e.target.value)}
                    max={new Date().toISOString().slice(0, 10)}
                    className="text-sm"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !stockCheck?.canDispatch}
                  onClick={handleDispatch}
                  className={`btn-primary flex items-center gap-2 ${
                    !stockCheck?.canDispatch ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                  title={
                    !stockCheck?.canDispatch
                      ? 'Cannot dispatch due to stock shortage'
                      : 'Confirm dispatch and update stock'
                  }
                >
                  <Truck className="h-4 w-4" />
                  {busy ? 'Processing Dispatch...' : 'Confirm Dispatch'}
                </button>
              </div>
              {!stockCheck?.canDispatch && (
                <p className="text-xs text-status-flag mt-2">
                  ⚠ Dispatch is blocked due to insufficient stock. Please produce more finished goods or adjust the invoice quantities.
                </p>
              )}
            </div>
          ) : (
            <div className="border-t border-gray-100 pt-4">
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle className="h-5 w-5 text-status-ok" />
                <div>
                  <div className="font-semibold text-status-ok">
                    Dispatched on {formatDate(selected.dispatchedAt)}
                  </div>
                  <div className="text-xs text-muted">
                    Stock movements have been recorded and finished goods inventory updated.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
