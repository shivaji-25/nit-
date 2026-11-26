import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import { formatDate, formatPaise, formatQty, rupeesToPaise } from '../../utils/format';

export default function PurchasesPage() {
  const { user } = useAuth();
  const canCreate = user?.role === 'admin' || user?.role === 'production';
  const toast = useToast();
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [raws, setRaws] = useState([]);
  const [packaging, setPackaging] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [supplier, setSupplier] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceRef, setInvoiceRef] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([
    { itemType: 'raw', item: '', qty: '', unit: 'kg', rateRupees: '', batchNo: '', expiry: '' },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, sRes, rRes, pkgRes] = await Promise.all([
        api.get('/purchases'),
        api.get('/masters/suppliers'),
        api.get('/masters/raw-materials'),
        api.get('/masters/packaging'),
      ]);
      setPurchases(pRes.purchases || []);
      setSuppliers(sRes.items || []);
      setRaws(rRes.items || []);
      setPackaging(pkgRes.items || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateLine = (idx, patch) => {
    setLines(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!supplier) {
      toast.error('Please select a supplier');
      return;
    }
    if (lines.length === 0) {
      toast.error('Please add at least one item line');
      return;
    }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.item) {
        toast.error(`Line #${i + 1}: Please select an item`);
        return;
      }
      if (!(Number(l.qty) > 0)) {
        toast.error(`Line #${i + 1}: Please enter a valid quantity greater than zero`);
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        supplier,
        date,
        invoiceRef,
        notes,
        lines: lines.map((l) => ({
          item: l.item,
          itemType: l.itemType,
          qty: Number(l.qty),
          unit: l.unit,
          ratePaise: rupeesToPaise(l.rateRupees),
          batchNo: l.batchNo,
          expiry: l.expiry || null,
        })),
      };
      const res = await api.post('/purchases', payload);
      toast.success(`Recorded receipt ${res.purchase.purchaseNo}`);
      setInvoiceRef('');
      setNotes('');
      setLines([{ itemType: 'raw', item: '', qty: '', unit: 'kg', rateRupees: '', batchNo: '', expiry: '' }]);
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'no', header: 'Receipt #', accessor: 'purchaseNo', sortable: true },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => formatDate(r.date),
    },
    {
      key: 'supplier',
      header: 'Supplier',
      searchValue: (r) => r.supplier?.name,
      render: (r) => r.supplier?.name || '-',
    },
    {
      key: 'items',
      header: 'Items',
      render: (r) =>
        (r.lines || [])
          .map((l) => `${l.item?.name || 'Item'}: ${formatQty(l.qty, l.unit)}${l.batchNo ? ` · Batch ${l.batchNo}` : ''}`)
          .join(', '),
    },
    {
      key: 'bill',
      header: 'Bill Ref',
      render: (r) => r.invoiceRef || '-',
    },
    {
      key: 'total',
      header: 'Total',
      sortable: true,
      sortValue: (r) => r.totalPaise,
      render: (r) => <span className="font-semibold">{formatPaise(r.totalPaise)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Raw Material & Packaging Receipts</h1>
        <p className="text-sm text-muted">
          Purchases post directly to the stock ledger and update weighted-average cost per item.
        </p>
      </div>

      {canCreate && (
      <form onSubmit={handleSubmit} className="card space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Supplier *</label>
            <select
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              className="w-full min-h-[44px]"
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} ({s.state})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Receipt Date *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Supplier Bill Ref</label>
            <input
              value={invoiceRef}
              onChange={(e) => setInvoiceRef(e.target.value)}
              placeholder="Optional bill no."
              className="w-full min-h-[44px]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              Purchase Lines
            </span>
            <button
              type="button"
              onClick={() =>
                setLines([...lines, { itemType: 'raw', item: '', qty: '', unit: 'kg', rateRupees: '', batchNo: '', expiry: '' }])
              }
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Add Line
            </button>
          </div>

          {lines.map((line, idx) => {
            const catalog = line.itemType === 'packaging' ? packaging : raws;
            return (
              <div key={idx} className="rounded-input border border-gray-200 p-2 space-y-2">
              <div className="grid gap-2 sm:grid-cols-12 items-center">
                <select
                  value={line.itemType}
                  onChange={(e) => updateLine(idx, { itemType: e.target.value, item: '' })}
                  className="sm:col-span-2 min-h-[44px]"
                >
                  <option value="raw">Raw Material</option>
                  <option value="packaging">Packaging</option>
                </select>
                <select
                  value={line.item}
                  onChange={(e) => {
                    const picked = catalog.find((c) => c._id === e.target.value);
                    updateLine(idx, {
                      item: e.target.value,
                      unit: picked?.baseUnit || line.unit,
                    });
                  }}
                  className="sm:col-span-4 min-h-[44px]"
                >
                  <option value="">-- Select Item --</option>
                  {catalog.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.baseUnit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="any"
                  placeholder="Qty"
                  value={line.qty}
                  onChange={(e) => updateLine(idx, { qty: e.target.value })}
                  className="sm:col-span-2 min-h-[44px]"
                />
                <select
                  value={line.unit}
                  onChange={(e) => updateLine(idx, { unit: e.target.value })}
                  className="sm:col-span-1 min-h-[44px]"
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="litre">litre</option>
                  <option value="ml">ml</option>
                  <option value="piece">piece</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Rate (Rs)"
                  value={line.rateRupees}
                  onChange={(e) => updateLine(idx, { rateRupees: e.target.value })}
                  className="sm:col-span-2 min-h-[44px]"
                />
                {lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 text-status-flag"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={line.batchNo}
                  maxLength={100}
                  placeholder="Batch / lot no. (optional)"
                  onChange={(e) => updateLine(idx, { batchNo: e.target.value })}
                  className="min-h-[40px]"
                />
                <input
                  type="date"
                  value={line.expiry}
                  onChange={(e) => updateLine(idx, { expiry: e.target.value })}
                  className="min-h-[40px]"
                  aria-label={`Expiry date for line ${idx + 1}`}
                />
              </div>
              </div>
            );
          })}
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Receipt Notes</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Condition on arrival, transport details, or quality observations"
            className="w-full"
          />
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary min-h-[44px]">
            {saving ? 'Posting Receipt...' : 'Save Purchase Receipt'}
          </button>
        </div>
      </form>
      )}

      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Purchase Register</h2>
        <DataTable columns={columns} data={purchases} loading={loading} searchPlaceholder="Search purchases..." />
      </div>
    </div>
  );
}
