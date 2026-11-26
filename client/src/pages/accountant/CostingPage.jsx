import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Factory, IndianRupee, TrendingUp, PackageCheck, X } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import { formatDate, formatPaise, formatQty } from '../../utils/format';

export default function CostingPage() {
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState({ products: [], runs: [] });
  const [loading, setLoading] = useState(true);

  const [selectedRun, setSelectedRun] = useState(null);
  const [runDetail, setRunDetail] = useState(null);
  const [detailError, setDetailError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const summaryRequestId = useRef(0);
  const detailRequestId = useRef(0);

  const loadSummary = useCallback(async () => {
    const requestId = ++summaryRequestId.current;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get(`/costing/summary${qs}`);
      if (requestId === summaryRequestId.current) {
        setData({ products: res.products || [], runs: res.runs || [] });
      }
    } catch (err) {
      if (requestId === summaryRequestId.current) {
        setData({ products: [], runs: [] });
        toast.error(err.message);
      }
    } finally {
      if (requestId === summaryRequestId.current) setLoading(false);
    }
  }, [from, to, toast]);

  useEffect(() => {
    loadSummary();
    return () => {
      summaryRequestId.current += 1;
    };
  }, [loadSummary]);

  const openRunDetail = async (row) => {
    const requestId = ++detailRequestId.current;
    setSelectedRun(row);
    setRunDetail(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      const res = await api.get(`/costing/run/${row.runId}`);
      if (requestId === detailRequestId.current) {
        setRunDetail(res.costing || null);
      }
    } catch (err) {
      if (requestId === detailRequestId.current) setDetailError(err.message);
    } finally {
      if (requestId === detailRequestId.current) setDetailLoading(false);
    }
  };

  const kpis = useMemo(() => {
    const runs = data.runs || [];
    const totalRuns = runs.length;
    const totalPackets = runs.reduce((s, r) => s + (r.actualGoodOutput || 0), 0);
    const totalCostPaise = runs.reduce((s, r) => s + (r.totalCostPaise || 0), 0);
    const totalSalesPaise = runs.reduce(
      (sum, run) => sum + (run.sellingPricePaise || 0) * (run.actualGoodOutput || 0),
      0
    );
    const grossMarginPct =
      totalSalesPaise > 0
        ? (((totalSalesPaise - totalCostPaise) / totalSalesPaise) * 100).toFixed(2)
        : '0.00';
    return { totalRuns, totalPackets, totalCostPaise, grossMarginPct };
  }, [data.runs]);

  const damagedPackagingCostPaise = (runDetail?.damagedItems || []).reduce(
    (sum, item) => sum + (item.costPaise || 0),
    0
  );
  const recipeMaterialCostPaise = runDetail
    ? Math.max(
        0,
        runDetail.materialCostPaise -
          (runDetail.pouchesGoodCostPaise || 0) -
          (runDetail.cartonsCostPaise || 0) -
          damagedPackagingCostPaise
      )
    : 0;

  const productCols = [
    { key: 'name', header: 'Product', accessor: 'productName', sortable: true },
    {
      key: 'pack',
      header: 'Pack',
      render: (r) => `${r.packSize} ${r.unit}`,
    },
    { key: 'runs', header: 'Runs', accessor: 'runCount', sortable: true },
    {
      key: 'packets',
      header: 'Good Packets',
      sortable: true,
      sortValue: (r) => r.totalGoodPackets,
      render: (r) => r.totalGoodPackets.toLocaleString('en-IN'),
    },
    {
      key: 'matCost',
      header: 'Material Cost',
      render: (r) => formatPaise(r.totalMaterialCostPaise),
    },
    {
      key: 'overheads',
      header: 'Overheads',
      render: (r) => formatPaise(r.totalOverheadPaise),
    },
    {
      key: 'avgCost',
      header: 'Avg Cost / Pkt',
      sortable: true,
      sortValue: (r) => r.avgCostPerPacketPaise,
      render: (r) => <span className="font-semibold">{formatPaise(r.avgCostPerPacketPaise)}</span>,
    },
    {
      key: 'selling',
      header: 'Selling Price',
      render: (r) => formatPaise(r.sellingPricePaise),
    },
    {
      key: 'margin',
      header: 'Margin / Pkt',
      render: (r) => (
        <span className={r.marginPerPacketPaise >= 0 ? 'font-semibold text-status-ok' : 'font-semibold text-status-flag'}>
          {formatPaise(r.marginPerPacketPaise)} ({r.marginPct}%)
        </span>
      ),
    },
  ];

  const runCols = [
    { key: 'runNo', header: 'Run #', accessor: 'runNo', sortable: true },
    { key: 'date', header: 'Date', render: (r) => formatDate(r.date) },
    { key: 'product', header: 'Product', accessor: 'productName', sortable: true },
    {
      key: 'good',
      header: 'Good Packets',
      sortable: true,
      sortValue: (r) => r.actualGoodOutput,
      render: (r) => r.actualGoodOutput.toLocaleString('en-IN'),
    },
    {
      key: 'mat',
      header: 'Material Cost',
      render: (r) => formatPaise(r.materialCostPaise),
    },
    {
      key: 'labour',
      header: 'Labour',
      render: (r) => formatPaise(r.labourPaise),
    },
    {
      key: 'power',
      header: 'Power & Gas',
      render: (r) => formatPaise(r.powerGasPaise),
    },
    {
      key: 'total',
      header: 'Total Cost',
      sortable: true,
      sortValue: (r) => r.totalCostPaise,
      render: (r) => <span className="font-semibold">{formatPaise(r.totalCostPaise)}</span>,
    },
    {
      key: 'perPkt',
      header: 'Cost / Pkt',
      render: (r) => formatPaise(r.costPerPacketPaise),
    },
    {
      key: 'marginPct',
      header: 'Margin %',
      sortable: true,
      sortValue: (r) => r.marginPct,
      render: (r) => (
        <span className={r.marginPct >= 0 ? 'font-bold text-status-ok' : 'font-bold text-status-flag'}>
          {r.marginPct}%
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Batch Costing & Product Margins</h1>
          <p className="text-sm text-muted">
            Material valuation, production overheads, cost per packet, and gross margin analysis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="text-sm"
            aria-label="From date"
          />
          <span className="text-xs text-muted">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="text-sm"
            aria-label="To date"
          />
          {(from || to) && (
            <button
              type="button"
              onClick={() => {
                setFrom('');
                setTo('');
              }}
              className="btn-secondary px-2.5 py-2 text-xs"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Production Runs</div>
            <div className="text-xl font-bold text-ink">{kpis.totalRuns}</div>
          </div>
          <Factory className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Good Packets Produced</div>
            <div className="text-xl font-bold text-ink">{kpis.totalPackets.toLocaleString('en-IN')}</div>
          </div>
          <PackageCheck className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Total Mfg Cost</div>
            <div className="text-xl font-bold text-ink">{formatPaise(kpis.totalCostPaise)}</div>
          </div>
          <IndianRupee className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Weighted Gross Margin</div>
            <div className={`text-xl font-bold ${Number(kpis.grossMarginPct) >= 0 ? 'text-status-ok' : 'text-status-flag'}`}>
            {kpis.grossMarginPct}%
            </div>
          </div>
          <TrendingUp className="h-7 w-7 text-status-ok opacity-25" />
        </div>
      </div>

      {/* Product-wise Summary */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Product-wise Cost & Margin Summary</h2>
        <DataTable
          columns={productCols}
          data={data.products}
          loading={loading}
          searchPlaceholder="Search products..."
        />
      </div>

      {/* Run-wise Breakdown */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">
          Batch Run Costing ({data.runs.length}) — Click a row for ingredient breakdown
        </h2>
        <DataTable
          columns={runCols}
          data={data.runs}
          loading={loading}
          onRowClick={openRunDetail}
          searchPlaceholder="Search run # or product..."
        />
      </div>

      {/* Batch Detail Drawer */}
      {selectedRun && (
        <div className="card space-y-4 border-primary/25">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-ink">
                Batch Cost Breakdown: {selectedRun.runNo} &middot; {selectedRun.productName}
              </h2>
              <p className="text-xs text-muted">
                Good Output: {selectedRun.actualGoodOutput} packets &middot; Total Cost:{' '}
                {formatPaise(selectedRun.totalCostPaise)} &middot; Cost/Pkt:{' '}
                {formatPaise(selectedRun.costPerPacketPaise)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                detailRequestId.current += 1;
                setSelectedRun(null);
                setRunDetail(null);
                setDetailError('');
              }}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>

          {detailLoading ? (
            <div className="py-4 text-sm text-muted">Loading batch breakdown...</div>
          ) : detailError ? (
            <div className="rounded-input border border-red-200 bg-red-50 p-3 text-sm text-status-flag">
              Unable to load this batch breakdown: {detailError}
            </div>
          ) : !runDetail ? (
            <div className="py-4 text-sm text-muted">No cost detail is available for this run.</div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase text-muted">Issued Materials Cost</h3>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200 text-xs">
                    <thead className="bg-gray-50 text-muted">
                      <tr>
                        <th className="px-3 py-2 text-left">Material</th>
                        <th className="px-3 py-2 text-right">Planned</th>
                        <th className="px-3 py-2 text-right">Actual</th>
                        <th className="px-3 py-2 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(runDetail.issuedMaterials || []).map((m, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-medium">{m.item?.name || m.name}</td>
                          <td className="px-3 py-2 text-right">{formatQty(m.plannedQty, m.unit)}</td>
                          <td className="px-3 py-2 text-right">{formatQty(m.actualQty, m.unit)}</td>
                          <td className="px-3 py-2 text-right font-semibold">
                            {formatPaise(m.costPaise || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3 rounded-input bg-canvas p-4 text-xs">
                <h3 className="font-semibold uppercase text-muted">Cost & Margin Waterfall</h3>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted">Recipe & Other Materials</span>
                    <span className="font-medium">{formatPaise(recipeMaterialCostPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Pouches (Good Output)</span>
                    <span className="font-medium">{formatPaise(runDetail.pouchesGoodCostPaise || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Cartons Used</span>
                    <span className="font-medium">{formatPaise(runDetail.cartonsCostPaise || 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Damaged Packaging</span>
                    <span className="font-medium">{formatPaise(damagedPackagingCostPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Labour Overhead</span>
                    <span className="font-medium">{formatPaise(runDetail.labourPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Power & Gas Overhead</span>
                    <span className="font-medium">{formatPaise(runDetail.powerGasPaise)}</span>
                  </div>
                  <div className="border-t border-gray-200 pt-1.5 flex justify-between font-bold text-ink">
                    <span>Total Batch Cost</span>
                    <span>{formatPaise(runDetail.totalCostPaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-primary">
                    <span>Cost Per Packet</span>
                    <span>{formatPaise(runDetail.costPerPacketPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Selling Price / Packet</span>
                    <span>{formatPaise(runDetail.sellingPricePaise)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-status-ok">
                    <span>Gross Margin / Packet</span>
                    <span>
                      {formatPaise(runDetail.marginPerPacketPaise)} ({runDetail.marginPct}%)
                    </span>
                  </div>
                </div>
                <div className="space-y-2 lg:col-span-2">
                  <h3 className="text-xs font-semibold uppercase text-muted">Damaged Packaging</h3>
                  {(runDetail.damagedItems || []).length === 0 ? (
                    <p className="text-xs text-muted">No damaged packaging was recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200 text-xs">
                        <thead className="bg-gray-50 text-muted">
                          <tr>
                            <th className="px-3 py-2 text-left">Item</th>
                            <th className="px-3 py-2 text-right">Quantity</th>
                            <th className="px-3 py-2 text-right">Cost</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {runDetail.damagedItems.map((item, index) => (
                            <tr key={index}>
                              <td className="px-3 py-2">{item.item?.name || item.name || 'Packaging'}</td>
                              <td className="px-3 py-2 text-right">{formatQty(item.qty, item.unit)}</td>
                              <td className="px-3 py-2 text-right">{formatPaise(item.costPaise || 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
