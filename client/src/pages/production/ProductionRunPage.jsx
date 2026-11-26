import React, { useEffect, useState, useCallback } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import VarianceBadge from '../../components/ui/VarianceBadge';
import DataTable from '../../components/ui/DataTable';
import { formatDate, formatPaise, formatQty, rupeesToPaise } from '../../utils/format';

export default function ProductionRunPage() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [loadingRunId, setLoadingRunId] = useState(null);

  const [productId, setProductId] = useState('');
  const [batches, setBatches] = useState(1);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [plan, setPlan] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [actualGoodOutput, setActualGoodOutput] = useState('');
  const [damagedPouches, setDamagedPouches] = useState('0');
  const [damagedCartons, setDamagedCartons] = useState('0');
  const [cartonsUsed, setCartonsUsed] = useState('0');
  const [labourRupees, setLabourRupees] = useState('0');
  const [powerGasRupees, setPowerGasRupees] = useState('0');
  const [notes, setNotes] = useState('');

  const [lastResult, setLastResult] = useState(null);
  const [editingRun, setEditingRun] = useState(null);
  const [editLabour, setEditLabour] = useState('');
  const [editPower, setEditPower] = useState('');

  const loadInit = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, rRes] = await Promise.all([
        api.get('/masters/products'),
        api.get('/production-runs'),
      ]);
      const prodList = pRes.items || [];
      setProducts(prodList);
      setRuns(rRes.runs || []);
      if (prodList.length > 0 && !productId) {
        setProductId(prodList[0]._id);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast, productId]);

  useEffect(() => {
    loadInit();
  }, [loadInit]);

  useEffect(() => {
    let cancelled = false;
    if (!productId || !(Number(batches) > 0)) {
      setPlan(null);
      setMaterials([]);
      setPlanError('');
      setPlanLoading(false);
    } else {
      setPlanLoading(true);
      setPlanError('');
      setPlan(null);
      setMaterials([]);
      api
        .get(`/boms/for-product/${productId}?batches=${batches}`)
        .then((res) => {
          if (cancelled) return;
          setPlan(res);
          setMaterials(
            (res.expectedLines || []).map((l) => ({
              ...l,
              actualQty: String(l.plannedQty),
            }))
          );
          setActualGoodOutput(String(res.expectedOutputPackets));
          setCartonsUsed(String(res.packaging?.cartonsExpected || 0));
        })
        .catch((err) => {
          if (cancelled) return;
          setPlan(null);
          setMaterials([]);
          setPlanError(err.message || 'Unable to load the production plan');
        })
        .finally(() => {
          if (!cancelled) setPlanLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [productId, batches]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!plan) {
      toast.error('Selected product has no BOM configured');
      return;
    }
    const wholeCounts = [
      [actualGoodOutput, 'Good output'],
      [cartonsUsed, 'Cartons used'],
    ];
    if (plan.packaging?.pouchItem) wholeCounts.push([damagedPouches, 'Damaged pouches']);
    if (plan.packaging?.cartonItem) wholeCounts.push([damagedCartons, 'Damaged cartons']);
    if (
      wholeCounts.some(([value]) => {
        const number = Number(value);
        return !Number.isInteger(number) || number < 0;
      })
    ) {
      toast.error('Output and packaging counts must be whole numbers greater than or equal to zero');
      return;
    }
    if (
      materials.some((material) => {
        const quantity = Number(material.actualQty);
        return !Number.isFinite(quantity) || quantity < 0;
      })
    ) {
      toast.error('Material quantities must be valid numbers greater than or equal to zero');
      return;
    }
    if (
      labourRupees === '' ||
      powerGasRupees === '' ||
      !Number.isFinite(Number(labourRupees)) ||
      Number(labourRupees) < 0 ||
      !Number.isFinite(Number(powerGasRupees)) ||
      Number(powerGasRupees) < 0
    ) {
      toast.error('Labour and power/gas costs must be valid amounts greater than or equal to zero');
      return;
    }
    setSaving(true);
    try {
      const damagedItems = [];
      if (plan.packaging?.pouchItem && Number(damagedPouches) > 0) {
        damagedItems.push({
          item: plan.packaging.pouchItem._id,
          name: plan.packaging.pouchItem.name,
          qty: Number(damagedPouches),
          unit: plan.packaging.pouchItem.baseUnit || 'piece',
        });
      }
      if (plan.packaging?.cartonItem && Number(damagedCartons) > 0) {
        damagedItems.push({
          item: plan.packaging.cartonItem._id,
          name: plan.packaging.cartonItem.name,
          qty: Number(damagedCartons),
          unit: plan.packaging.cartonItem.baseUnit || 'piece',
        });
      }

      const payload = {
        product: productId,
        batches: Number(batches),
        date,
        issuedMaterials: materials.map((m) => ({
          item: m.item,
          itemType: m.itemType,
          name: m.name,
          plannedQty: Number(m.plannedQty),
          actualQty: Number(m.actualQty),
          unit: m.unit,
        })),
        actualGoodOutput: Number(actualGoodOutput),
        damagedItems,
        cartonsUsed: Number(cartonsUsed || 0),
        labourPaise: rupeesToPaise(labourRupees),
        powerGasPaise: rupeesToPaise(powerGasRupees),
        notes,
      };

      const res = await api.post('/production-runs', payload);
      setLastResult(res.run);
      toast.success(`Production run ${res.run.runNo} posted`);
      setDamagedPouches('0');
      setDamagedCartons('0');
      setLabourRupees('0');
      setPowerGasRupees('0');
      setNotes('');
      const rRes = await api.get('/production-runs');
      setRuns(rRes.runs || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleViewRun = async (run) => {
    setLoadingRunId(run._id);
    try {
      const res = await api.get(`/production-runs/${run._id}`);
      setLastResult(res.run);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingRunId(null);
    }
  };

  const handleUpdateOverheads = async (e) => {
    e.preventDefault();
    if (!editingRun) return;
    if (
      editLabour === '' ||
      editPower === '' ||
      !Number.isFinite(Number(editLabour)) ||
      Number(editLabour) < 0 ||
      !Number.isFinite(Number(editPower)) ||
      Number(editPower) < 0
    ) {
      toast.error('Labour and power/gas costs must be valid amounts greater than or equal to zero');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put(`/production-runs/${editingRun._id}`, {
        labourPaise: rupeesToPaise(editLabour),
        powerGasPaise: rupeesToPaise(editPower),
        reason: 'Floor overhead update',
      });
      toast.success(`Updated overheads on ${res.run.runNo}`);
      setLastResult(res.run);
      setEditingRun(null);
      const rRes = await api.get('/production-runs');
      setRuns(rRes.runs || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const runColumns = [
    { key: 'runNo', header: 'Run #', accessor: 'runNo', sortable: true },
    {
      key: 'date',
      header: 'Date',
      render: (r) => formatDate(r.date),
    },
    {
      key: 'product',
      header: 'Product',
      searchValue: (r) => r.product?.name,
      render: (r) => r.product?.name || '-',
    },
    {
      key: 'output',
      header: 'Output (Exp / Good)',
      render: (r) => `${r.expectedOutput} / ${r.actualGoodOutput} pkts`,
    },
    {
      key: 'yield',
      header: 'Yield Var.',
      render: (r) => <VarianceBadge variancePct={r.yieldVariancePct} flagged={r.yieldFlagged} />,
    },
    {
      key: 'cost',
      header: 'Cost / Pkt',
      render: (r) => <span className="font-semibold">{formatPaise(r.costPerPacketPaise)}</span>,
    },
    {
      key: 'actions',
      header: 'Run Details',
      render: (r) => (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleViewRun(r)}
            disabled={loadingRunId === r._id}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            {loadingRunId === r._id ? 'Loading...' : 'View'}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingRun(r);
              setEditLabour(String((r.labourPaise || 0) / 100));
              setEditPower(String((r.powerGasPaise || 0) / 100));
            }}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            Edit Overheads
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Production Run & Variance Engine</h1>
        <p className="text-sm text-muted">
          Materials auto-fill from the shared BOM. Saving posts issues, wastage, and finished output in one transaction.
        </p>
      </div>

      <form onSubmit={handleSave} className="card space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Product *</label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full min-h-[48px] text-base"
            >
              {products.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} ({p.packSize} {p.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Batches *</label>
            <input
              type="number"
              step="0.5"
              min="0.1"
              required
              value={batches}
              onChange={(e) => setBatches(e.target.value)}
              className="w-full min-h-[48px] text-base"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Run Date *</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[48px] text-base"
            />
          </div>
        </div>

        {plan ? (
          <>
            <div className="rounded-input bg-primary-light/60 px-4 py-3 text-sm flex flex-wrap justify-between gap-2">
              <span>
                BOM: <strong>{plan.bom.name}</strong> ({plan.bom.batchOutputWeight}{' '}
                {plan.bom.batchOutputUnit}/batch)
              </span>
              <span>
                Expected Good Output: <strong>{plan.expectedOutputPackets} packets</strong>
              </span>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-muted">
                Actual Material Consumption
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {materials.map((m, idx) => (
                  <div key={m.item} className="rounded-input border border-gray-200 p-3 space-y-1">
                    <div className="flex items-center justify-between text-sm font-semibold">
                      <span>{m.name}</span>
                      <span className="text-xs text-muted">
                        Plan: {formatQty(m.plannedQty, m.unit)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        required
                        value={m.actualQty}
                        onChange={(e) =>
                          setMaterials(
                            materials.map((row, i) =>
                              i === idx ? { ...row, actualQty: e.target.value } : row
                            )
                          )
                        }
                        className="w-full min-h-[48px] text-base font-medium"
                      />
                      <span className="text-sm font-medium text-muted">{m.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-6">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Good Output (Packets) *
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={actualGoodOutput}
                  onChange={(e) => setActualGoodOutput(e.target.value)}
                  className="w-full min-h-[48px] text-base font-semibold"
                />
              </div>
              {plan.packaging?.cartonItem ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Damaged Cartons
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={damagedCartons}
                    onChange={(e) => setDamagedCartons(e.target.value)}
                    className="w-full min-h-[48px] text-base"
                  />
                </div>
              ) : null}
              {plan.packaging?.pouchItem ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">
                    Damaged Pouches
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={damagedPouches}
                    onChange={(e) => setDamagedPouches(e.target.value)}
                    className="w-full min-h-[48px] text-base"
                  />
                </div>
              ) : null}
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Cartons Used
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={cartonsUsed}
                  onChange={(e) => setCartonsUsed(e.target.value)}
                  className="w-full min-h-[48px] text-base"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Labour (Rs)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={labourRupees}
                  onChange={(e) => setLabourRupees(e.target.value)}
                  className="w-full min-h-[48px] text-base"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Power & Gas (Rs)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={powerGasRupees}
                  onChange={(e) => setPowerGasRupees(e.target.value)}
                  className="w-full min-h-[48px] text-base"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">
                Production Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Batch observations, quality checks, or exceptions"
                className="w-full text-base"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="btn-primary min-h-[48px] px-6 text-base"
              >
                {saving ? 'Posting Run...' : 'Save Production Run'}
              </button>
            </div>
          </>
        ) : planLoading ? (
          <div className="rounded-input border border-gray-200 bg-gray-50 p-4 text-sm text-muted">
            Loading BOM and production plan...
          </div>
        ) : planError ? (
          <div className="rounded-input border border-red-200 bg-red-50 p-4 text-sm text-status-flag">
            Unable to load the production plan: {planError}
          </div>
        ) : !productId ? (
          <div className="rounded-input border border-amber-200 bg-amber-50 p-4 text-sm text-status-warn">
            No active products are available for a production run.
          </div>
        ) : (
          <div className="rounded-input border border-amber-200 bg-amber-50 p-4 text-sm text-status-warn">
            No BOM assigned to this product yet. Ask Admin to link a BOM in the BOM Editor.
          </div>
        )}
      </form>

      {lastResult && (
        <div className="card space-y-4 border-primary/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {lastResult.hasAlerts ? (
                <AlertTriangle className="h-5 w-5 text-status-flag" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-status-ok" />
              )}
              <h2 className="text-base font-bold text-ink">
                Run Result: {lastResult.runNo} ({lastResult.product?.name})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setLastResult(null)}
              className="text-xs text-muted hover:text-ink"
            >
              Close details
            </button>
            <VarianceBadge
              variancePct={lastResult.yieldVariancePct}
              flagged={lastResult.yieldFlagged}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-input bg-canvas p-3">
              <div className="text-xs text-muted">Yield (Good / Expected)</div>
              <div className="text-lg font-bold">
                {lastResult.actualGoodOutput} / {lastResult.expectedOutput} pkts
              </div>
            </div>
            <div className="rounded-input bg-canvas p-3">
              <div className="text-xs text-muted">Material Cost</div>
              <div className="text-lg font-bold">{formatPaise(lastResult.materialCostPaise)}</div>
            </div>
            <div className="rounded-input bg-canvas p-3">
              <div className="text-xs text-muted">Overheads (Labour + Power)</div>
              <div className="text-lg font-bold">
                {formatPaise((lastResult.labourPaise || 0) + (lastResult.powerGasPaise || 0))}
              </div>
            </div>
            <div className="rounded-input bg-primary-light p-3">
              <div className="text-xs text-primary">Cost per Good Packet</div>
              <div className="text-lg font-bold text-primary">
                {formatPaise(lastResult.costPerPacketPaise)}
              </div>
            </div>
          </div>

          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-xs text-muted">
              <tr>
                <th className="px-3 py-2 text-left">Material</th>
                <th className="px-3 py-2 text-right">Planned</th>
                <th className="px-3 py-2 text-right">Actual</th>
                <th className="px-3 py-2 text-right">Cost</th>
                <th className="px-3 py-2 text-right">Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {lastResult.issuedMaterials.map((m, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2 font-medium">{m.name || m.item?.name}</td>
                  <td className="px-3 py-2 text-right">{formatQty(m.plannedQty, m.unit)}</td>
                  <td className="px-3 py-2 text-right">{formatQty(m.actualQty, m.unit)}</td>
                  <td className="px-3 py-2 text-right">{formatPaise(m.costPaise)}</td>
                  <td className="px-3 py-2 text-right">
                    <VarianceBadge variancePct={m.variancePct} flagged={m.flagged} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            <div className="rounded-input bg-canvas p-3">
              <div className="text-xs text-muted">Packaging used</div>
              <div className="font-medium">
                Good pouches: {lastResult.actualGoodOutput} · Cartons: {lastResult.cartonsUsed}
              </div>
            </div>
            <div className="rounded-input bg-canvas p-3">
              <div className="text-xs text-muted">Damaged packaging</div>
              {lastResult.damagedItems?.length ? (
                <ul className="mt-1 space-y-1">
                  {lastResult.damagedItems.map((item, idx) => (
                    <li key={`${item.item?._id || item.item}-${idx}`}>
                      {item.name || item.item?.name || 'Packaging'}: {formatQty(item.qty, item.unit)}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-1">None recorded</div>
              )}
            </div>
          </div>
          {lastResult.notes ? (
            <div className="rounded-input bg-canvas p-3 text-sm">
              <div className="text-xs text-muted">Production notes</div>
              <p className="mt-1 whitespace-pre-wrap">{lastResult.notes}</p>
            </div>
          ) : null}
        </div>
      )}

      {editingRun && (
        <form onSubmit={handleUpdateOverheads} className="card space-y-3 border-accent">
          <div className="flex items-center justify-between">
            <h3 className="font-bold">Update Overheads for {editingRun.runNo}</h3>
            <button
              type="button"
              onClick={() => setEditingRun(null)}
              className="text-xs text-muted"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-muted">Labour (Rs)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={editLabour}
                onChange={(e) => setEditLabour(e.target.value)}
                className="w-full min-h-[44px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted">Power & Gas (Rs)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={editPower}
                onChange={(e) => setEditPower(e.target.value)}
                className="w-full min-h-[44px]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Updating...' : 'Save Overheads & Recalculate'}
            </button>
          </div>
        </form>
      )}

      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Production History</h2>
        <DataTable columns={runColumns} data={runs} loading={loading} searchPlaceholder="Search runs..." />
      </div>
    </div>
  );
}
