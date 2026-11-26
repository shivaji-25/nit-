import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Package,
  AlertTriangle,
  IndianRupee,
  Layers,
  PlusCircle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDateTime, formatPaise, formatQty, rupeesToPaise } from '../../utils/format';

const CATEGORY_FILTERS = [
  { key: 'all', label: 'All Items' },
  { key: 'raw', label: 'Raw Materials' },
  { key: 'packaging', label: 'Packaging' },
  { key: 'finished', label: 'Finished Goods' },
  { key: 'low', label: 'Low Stock Only' },
];

export default function StockPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canEdit = user?.role === 'production' || user?.role === 'admin';

  const [summary, setSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [asOfDate, setAsOfDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Ledger drawer state
  const [selectedItem, setSelectedItem] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');

  // Stock action form state ('opening' | 'adjustment' | null)
  const [actionMode, setActionMode] = useState(null);
  const [formItem, setFormItem] = useState('');
  const [formQty, setFormQty] = useState('');
  const [formDirection, setFormDirection] = useState('in'); // for adjustment
  const [formRateRupees, setFormRateRupees] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formBatchNo, setFormBatchNo] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const qs = asOfDate ? `?asOfDate=${asOfDate}` : '';
      const res = await api.get(`/stock/summary${qs}`);
      setSummary(res.items || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast, asOfDate]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const fetchLedger = useCallback(
    async (itemRow, fromVal = ledgerFrom, toVal = ledgerTo) => {
      if (!itemRow) return;
      setLedgerLoading(true);
      try {
        const params = new URLSearchParams();
        if (fromVal) params.set('from', fromVal);
        if (toVal) params.set('to', toVal);
        const qs = params.toString() ? `?${params.toString()}` : '';
        const res = await api.get(`/stock/ledger/${itemRow.item}${qs}`);
        setLedger(res);
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLedgerLoading(false);
      }
    },
    [toast, ledgerFrom, ledgerTo]
  );

  const openLedger = (row) => {
    setSelectedItem(row);
    setLedgerFrom('');
    setLedgerTo('');
    fetchLedger(row, '', '');
  };

  const openActionModal = (mode) => {
    setActionMode(mode);
    const first = summary[0];
    setFormItem(first?.item || '');
    setFormQty('');
    setFormDirection('in');
    setFormRateRupees('');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormBatchNo('');
    setFormNotes(mode === 'opening' ? 'Opening stock balance' : '');
  };

  const selectedFormItemObj = useMemo(
    () => summary.find((s) => s.item === formItem) || null,
    [summary, formItem]
  );

  const handleActionSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFormItemObj) {
      toast.error('Please select an item');
      return;
    }
    const qtyNum = Number(formQty);
    if (!(qtyNum > 0)) {
      toast.error('Quantity must be greater than zero');
      return;
    }

    setSubmitting(true);
    try {
      if (actionMode === 'opening') {
        await api.post('/stock/opening', {
          item: selectedFormItemObj.item,
          itemType: selectedFormItemObj.itemType,
          qty: qtyNum,
          unit: selectedFormItemObj.unit,
          unitRatePaise: rupeesToPaise(formRateRupees || 0),
          date: formDate,
          batchNo: formBatchNo,
          notes: formNotes || 'Opening stock',
        });
        toast.success(`Opening stock recorded for ${selectedFormItemObj.name}`);
      } else {
        await api.post('/stock/adjustment', {
          item: selectedFormItemObj.item,
          itemType: selectedFormItemObj.itemType,
          qtyIn: formDirection === 'in' ? qtyNum : 0,
          qtyOut: formDirection === 'out' ? qtyNum : 0,
          unit: selectedFormItemObj.unit,
          unitRatePaise: formDirection === 'in' ? rupeesToPaise(formRateRupees || 0) : 0,
          date: formDate,
          batchNo: formBatchNo,
          notes: formNotes || 'Stock adjustment',
        });
        toast.success(`Stock adjustment recorded for ${selectedFormItemObj.name}`);
      }
      setActionMode(null);
      await loadSummary();
      if (selectedItem && selectedItem.item === selectedFormItemObj.item) {
        fetchLedger(selectedItem);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // KPI calculations
  const totalValuePaise = useMemo(
    () => summary.reduce((acc, r) => acc + (r.valuePaise || 0), 0),
    [summary]
  );
  const lowStockCount = useMemo(
    () => summary.filter((r) => r.lowStock).length,
    [summary]
  );
  const categoryCounts = useMemo(
    () => ({
      raw: summary.filter((r) => r.itemType === 'raw').length,
      packaging: summary.filter((r) => r.itemType === 'packaging').length,
      finished: summary.filter((r) => r.itemType === 'finished').length,
    }),
    [summary]
  );

  const filteredSummary = useMemo(() => {
    if (categoryFilter === 'all') return summary;
    if (categoryFilter === 'low') return summary.filter((r) => r.lowStock);
    return summary.filter((r) => r.itemType === categoryFilter);
  }, [summary, categoryFilter]);

  const columns = [
    { key: 'name', header: 'Item', accessor: 'name', sortable: true },
    {
      key: 'itemType',
      header: 'Category',
      accessor: 'itemType',
      render: (r) => <span className="capitalize text-muted">{r.itemType}</span>,
    },
    {
      key: 'opening',
      header: 'Opening',
      render: (r) => formatQty(r.openingQty, r.unit),
    },
    {
      key: 'receipts',
      header: 'Receipts',
      render: (r) => formatQty(r.receiptsQty, r.unit),
    },
    {
      key: 'issues',
      header: 'Issues',
      render: (r) => formatQty(r.issuesQty, r.unit),
    },
    {
      key: 'adjustment',
      header: 'Adjustment',
      render: (r) => {
        if (!r.adjustmentQty) return <span className="text-muted">-</span>;
        return (
          <span className={r.adjustmentQty > 0 ? 'text-status-ok' : 'text-status-flag'}>
            {r.adjustmentQty > 0 ? `+${formatQty(r.adjustmentQty, r.unit)}` : formatQty(r.adjustmentQty, r.unit)}
          </span>
        );
      },
    },
    {
      key: 'closing',
      header: 'Closing Stock',
      sortable: true,
      sortValue: (r) => r.closingQty,
      render: (r) => (
        <span className={`font-bold ${r.lowStock ? 'text-status-flag' : 'text-ink'}`}>
          {formatQty(r.closingQty, r.unit)}
        </span>
      ),
    },
    {
      key: 'avgCost',
      header: 'Wtd Avg Rate',
      render: (r) => formatPaise(Math.round(r.avgUnitCostPaise || 0)),
    },
    {
      key: 'value',
      header: 'Stock Value',
      sortable: true,
      sortValue: (r) => r.valuePaise,
      render: (r) => formatPaise(r.valuePaise),
    },
    {
      key: 'status',
      header: 'Level',
      render: (r) =>
        r.lowStock ? (
          <StatusChip status="shortage" label={`Low (Min ${r.reorderLevel})`} />
        ) : (
          <StatusChip status="sufficient" label="OK" />
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Derived Stock Summary & Ledger</h1>
          <p className="text-sm text-muted">
            Balances are computed directly from immutable StockMovement records. Click any row to inspect its ledger.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted">As of:</label>
            <input
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="text-xs"
            />
            {asOfDate && (
              <button
                type="button"
                onClick={() => setAsOfDate('')}
                className="btn-secondary px-2 py-1 text-xs"
              >
                Clear
              </button>
            )}
          </div>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => openActionModal('opening')}
                className="btn-secondary text-xs"
              >
                <PlusCircle className="h-4 w-4 text-primary" /> Opening Stock
              </button>
              <button
                type="button"
                onClick={() => openActionModal('adjustment')}
                className="btn-primary text-xs"
              >
                <SlidersHorizontal className="h-4 w-4" /> Stock Adjustment
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Tracked SKUs & Materials</div>
            <div className="text-xl font-bold text-ink">{summary.length}</div>
          </div>
          <Package className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Total Inventory Value</div>
            <div className="text-xl font-bold text-primary">{formatPaise(totalValuePaise)}</div>
          </div>
          <IndianRupee className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Low Stock Alerts</div>
            <div className={`text-xl font-bold ${lowStockCount > 0 ? 'text-status-flag' : 'text-status-ok'}`}>
              {lowStockCount}
            </div>
          </div>
          <AlertTriangle className={`h-7 w-7 opacity-25 ${lowStockCount > 0 ? 'text-status-flag' : 'text-status-ok'}`} />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Categories (Raw / Pack / FG)</div>
            <div className="text-base font-bold text-ink">
              {categoryCounts.raw} / {categoryCounts.packaging} / {categoryCounts.finished}
            </div>
          </div>
          <Layers className="h-7 w-7 text-muted opacity-25" />
        </div>
      </div>

      {/* Opening Stock / Adjustment Form */}
      {actionMode && canEdit && (
        <form onSubmit={handleActionSubmit} className="card space-y-4 border-primary/30 bg-primary-light/10">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">
              {actionMode === 'opening' ? 'Record Opening Stock Balance' : 'Record Stock Adjustment'}
            </h2>
            <button
              type="button"
              onClick={() => setActionMode(null)}
              className="rounded-lg p-1 text-muted hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-5">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-muted">Item *</label>
              <select
                value={formItem}
                onChange={(e) => setFormItem(e.target.value)}
                className="w-full text-sm"
                required
              >
                <option value="">-- Select Item --</option>
                {summary.map((s) => (
                  <option key={s.item} value={s.item}>
                    [{s.itemType.toUpperCase()}] {s.name} ({s.unit})
                  </option>
                ))}
              </select>
            </div>
            {actionMode === 'adjustment' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Direction *</label>
                <select
                  value={formDirection}
                  onChange={(e) => setFormDirection(e.target.value)}
                  className="w-full text-sm"
                >
                  <option value="in">Add (+ In)</option>
                  <option value="out">Deduct (- Out)</option>
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Quantity ({selectedFormItemObj?.unit || 'unit'}) *
              </label>
              <input
                type="number"
                step="any"
                min="0.001"
                value={formQty}
                onChange={(e) => setFormQty(e.target.value)}
                placeholder="0.00"
                className="w-full text-sm"
                required
              />
            </div>
            {(actionMode === 'opening' || formDirection === 'in') && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Rate (Rs / {selectedFormItemObj?.unit || 'unit'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formRateRupees}
                  onChange={(e) => setFormRateRupees(e.target.value)}
                  placeholder="0.00"
                  className="w-full text-sm"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Date *</label>
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full text-sm"
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3 flex-1">
              <input
                value={formBatchNo}
                onChange={(e) => setFormBatchNo(e.target.value)}
                placeholder="Batch No (optional)"
                className="w-44 text-sm"
              />
              <input
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Reason / Audit notes..."
                className="flex-1 min-w-[200px] text-sm"
              />
            </div>
            <button type="submit" disabled={submitting} className="btn-primary text-sm">
              {submitting ? 'Saving...' : 'Post Movement'}
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORY_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setCategoryFilter(f.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              categoryFilter === f.key
                ? 'bg-primary text-white shadow-sm'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {f.label}
            {f.key === 'low' && lowStockCount > 0 && ` (${lowStockCount})`}
          </button>
        ))}
      </div>

      {/* Summary Data Table */}
      <div className="card">
        <DataTable
          columns={columns}
          data={filteredSummary}
          loading={loading}
          onRowClick={openLedger}
          searchPlaceholder="Search raw, packaging, or finished goods..."
        />
      </div>

      {/* Item Ledger Drawer */}
      {selectedItem && (
        <div className="card space-y-4 border-primary/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">
                Stock Ledger: {selectedItem.name} ({selectedItem.unit})
              </h2>
              {ledger && (
                <p className="text-xs text-muted">
                  Opening: {formatQty(ledger.openingQty, selectedItem.unit)} &middot; Closing:{' '}
                  <span className="font-semibold text-ink">
                    {formatQty(ledger.closingQty, selectedItem.unit)}
                  </span>{' '}
                  &middot; Value: {formatPaise(ledger.closingValuePaise)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={ledgerFrom}
                onChange={(e) => {
                  setLedgerFrom(e.target.value);
                  fetchLedger(selectedItem, e.target.value, ledgerTo);
                }}
                className="text-xs"
                aria-label="Ledger from date"
              />
              <span className="text-xs text-muted">to</span>
              <input
                type="date"
                value={ledgerTo}
                onChange={(e) => {
                  setLedgerTo(e.target.value);
                  fetchLedger(selectedItem, ledgerFrom, e.target.value);
                }}
                className="text-xs"
                aria-label="Ledger to date"
              />
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="btn-secondary px-3 py-1 text-xs"
              >
                Close
              </button>
            </div>
          </div>

          {ledgerLoading ? (
            <div className="text-sm text-muted py-4">Loading movements...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-xs">
                <thead className="bg-gray-50 text-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Movement</th>
                    <th className="px-3 py-2 text-left">Source Doc</th>
                    <th className="px-3 py-2 text-left">Notes / Batch</th>
                    <th className="px-3 py-2 text-left">User</th>
                    <th className="px-3 py-2 text-right">In</th>
                    <th className="px-3 py-2 text-right">Out</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                    <th className="px-3 py-2 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {ledgerFrom && ledger && (
                    <tr className="bg-gray-50/70 font-medium">
                      <td className="px-3 py-2 text-muted" colSpan={7}>
                        Opening Balance brought forward (before {ledgerFrom})
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatQty(ledger.openingQty, selectedItem.unit)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {formatPaise(ledger.openingValuePaise)}
                      </td>
                    </tr>
                  )}
                  {(ledger?.entries || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-6 text-center text-muted">
                        No stock movements recorded for this item in the selected period.
                      </td>
                    </tr>
                  ) : (
                    (ledger?.entries || []).map((e) => (
                      <tr key={e._id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(e.date)}</td>
                        <td className="px-3 py-2 capitalize">{e.movementType.replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2 text-muted">
                          {e.sourceDocType} ({String(e.sourceDocId).slice(-6)})
                        </td>
                        <td className="px-3 py-2 text-muted">
                          {e.notes || '-'}
                          {e.batchNo ? ` [Batch: ${e.batchNo}]` : ''}
                        </td>
                        <td className="px-3 py-2 text-muted">{e.user?.name || '-'}</td>
                        <td className="px-3 py-2 text-right text-status-ok">
                          {e.qtyIn > 0 ? `+${formatQty(e.qtyIn, e.unit)}` : '-'}
                        </td>
                        <td className="px-3 py-2 text-right text-status-flag">
                          {e.qtyOut > 0 ? `-${formatQty(e.qtyOut, e.unit)}` : '-'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatQty(e.runningQty, e.unit)}
                        </td>
                        <td className="px-3 py-2 text-right">{formatPaise(e.runningValuePaise)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
