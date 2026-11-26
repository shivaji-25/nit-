import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ShoppingBag,
  IndianRupee,
  PackageX,
  RefreshCw,
  TrendingUp,
  Warehouse,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import StatusChip from '../../components/ui/StatusChip';
import VarianceBadge from '../../components/ui/VarianceBadge';
import { formatDate, formatPaise, formatQty } from '../../utils/format';

export default function OwnerDashboardPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/reports/dashboard/owner');
      setData(res);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) return <div className="card">Loading executive dashboard...</div>;
  if (!data) return null;

  const {
    kpis,
    ageingSummary,
    stockLevels,
    lowStockItems,
    varianceAlerts,
    productCostAndMargin,
    recentOrders,
  } = data;

  const chartData = (productCostAndMargin || []).map((p) => ({
    name: p.productName,
    Cost: Number((p.avgCostPerPacketPaise / 100).toFixed(2)),
    SellingPrice: Number((p.sellingPricePaise / 100).toFixed(2)),
    Margin: Number((p.marginPerPacketPaise / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Owner Executive Dashboard</h1>
          <p className="text-sm text-muted">
            Live snapshot of orders, monthly revenue, derived stock levels, variance flags, and unit margins.
          </p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="btn-secondary text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div
          onClick={() => navigate('/reports')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted">Today&apos;s Orders</div>
            <div className="text-lg font-bold text-ink">{kpis.todayOrderCount}</div>
            <div className="text-[11px] text-muted truncate">{formatPaise(kpis.todayOrderValuePaise)}</div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/invoices')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-green-50 text-status-ok">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted">Month Sales</div>
            <div className="text-base font-bold text-ink truncate">
              {formatPaise(kpis.monthSalesPaise || 0)}
            </div>
            <div className="text-[11px] text-muted">{kpis.monthInvoiceCount || 0} invoice(s)</div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/payments')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-light text-status-warn">
            <IndianRupee className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted">Outstanding Dues</div>
            <div className="text-base font-bold text-status-warn truncate">
              {formatPaise(kpis.outstandingDuesPaise)}
            </div>
            <div className="text-[11px] text-status-ok truncate">
              Coll: {formatPaise(kpis.monthCollectionsPaise || 0)}
            </div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/stock')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
            <Warehouse className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted">Inventory Value</div>
            <div className="text-base font-bold text-ink truncate">
              {formatPaise(kpis.totalStockValuePaise || 0)}
            </div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/stock')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-status-warn">
            <PackageX className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-muted">Low Stock Items</div>
            <div className={`text-lg font-bold ${kpis.lowStockCount > 0 ? 'text-status-flag' : 'text-ink'}`}>
              {kpis.lowStockCount}
            </div>
          </div>
        </div>

        <div
          onClick={() => navigate('/reports/costing')}
          className="card cursor-pointer hover:border-primary/40 transition flex items-center gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-status-flag">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-muted">Variance Alerts</div>
            <div className="text-lg font-bold text-status-flag">{kpis.varianceAlertCount}</div>
          </div>
        </div>
      </div>

      {/* Receivables Ageing Strip */}
      {ageingSummary && (
        <div className="card">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">Receivables Ageing Overview</h2>
            <button
              type="button"
              onClick={() => navigate('/reports/payments')}
              className="text-xs font-medium text-primary hover:underline"
            >
              View Full Ageing &rarr;
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-input bg-canvas p-2.5">
              <div className="text-muted">0–30 Days</div>
              <div className="font-bold text-ink">{formatPaise(ageingSummary.bucket0_30)}</div>
            </div>
            <div className="rounded-input bg-canvas p-2.5">
              <div className="text-muted">31–60 Days</div>
              <div className="font-bold text-status-warn">{formatPaise(ageingSummary.bucket31_60)}</div>
            </div>
            <div className="rounded-input bg-canvas p-2.5">
              <div className="text-muted">61–90 Days</div>
              <div className="font-bold text-status-warn">{formatPaise(ageingSummary.bucket61_90)}</div>
            </div>
            <div className="rounded-input bg-canvas p-2.5">
              <div className="text-muted">90+ Days Overdue</div>
              <div className="font-bold text-status-flag">{formatPaise(ageingSummary.bucket90Plus)}</div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Cost per Packet vs Selling Price (Rs)</h2>
            <button
              type="button"
              onClick={() => navigate('/reports/costing')}
              className="text-xs font-medium text-primary hover:underline"
            >
              Full Costing &rarr;
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip formatter={(val) => `Rs ${Number(val).toFixed(2)}`} />
                <Legend />
                <Bar dataKey="Cost" fill="#E8A317" radius={[4, 4, 0, 0]} />
                <Bar dataKey="SellingPrice" fill="#1F5C3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 text-xs">
            {(productCostAndMargin || []).map((p) => (
              <div
                key={p.productId}
                className="flex items-center justify-between border-t border-gray-100 pt-1.5"
              >
                <span className="font-medium">{p.productName}</span>
                <span>
                  Cost: <strong>{formatPaise(p.avgCostPerPacketPaise)}</strong> &middot; Sell:{' '}
                  <strong>{formatPaise(p.sellingPricePaise)}</strong> &middot; Margin:{' '}
                  <strong
                    className={
                      p.marginPerPacketPaise >= 0 ? 'text-status-ok' : 'text-status-flag'
                    }
                  >
                    {formatPaise(p.marginPerPacketPaise)} ({p.marginPct}%)
                  </strong>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Stock Levels (Derived Ledger)</h2>
            <button
              type="button"
              onClick={() => navigate('/reports/stock')}
              className="text-xs font-medium text-primary hover:underline"
            >
              Stock Ledger &rarr;
            </button>
          </div>
          {lowStockItems?.length > 0 && (
            <div className="rounded-input border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-status-warn font-medium">
              Low stock alert: {lowStockItems.map((i) => i.name).join(', ')}
            </div>
          )}
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {(stockLevels || []).map((s) => {
              const target = Math.max(s.reorderLevel * 2, s.closingQty, 1);
              const pct = Math.min(100, Math.round((s.closingQty / target) * 100));
              return (
                <div key={s.item} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-ink">
                      {s.name}{' '}
                      <span className="capitalize text-muted">({s.itemType})</span>
                    </span>
                    <span className={s.lowStock ? 'font-bold text-status-flag' : 'font-semibold'}>
                      {formatQty(s.closingQty, s.unit)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                    <div
                      className={`h-full rounded-full ${
                        s.lowStock ? 'bg-status-flag' : 'bg-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="text-base font-bold text-ink">Production Variance Alerts</h2>
          {varianceAlerts.length === 0 ? (
            <div className="text-sm text-muted">No variance alerts flagged.</div>
          ) : (
            <div className="space-y-2">
              {varianceAlerts.map((a) => (
                <div
                  key={a.runId}
                  className="rounded-input border border-red-200 bg-red-50/40 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink">
                      {a.runNo} &middot; {a.productName}
                    </span>
                    {a.yieldFlagged && (
                      <VarianceBadge variancePct={a.yieldVariancePct} flagged />
                    )}
                  </div>
                  {(a.flaggedMaterials || []).map((m, idx) => (
                    <div key={idx} className="flex items-center justify-between text-gray-700">
                      <span>
                        {m.name}: planned {m.plannedQty} vs actual {m.actualQty} {m.unit}
                      </span>
                      <VarianceBadge variancePct={m.variancePct} flagged />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Recent Orders</h2>
            <button
              type="button"
              onClick={() => navigate('/dashboard/audit')}
              className="text-xs font-medium text-primary hover:underline"
            >
              Audit Trail &rarr;
            </button>
          </div>
          <div className="space-y-2">
            {(recentOrders || []).map((o) => (
              <div
                key={o._id}
                className="flex items-center justify-between border-b border-gray-100 pb-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-ink">
                    {o.orderNo} &middot; {o.customer?.name}
                  </div>
                  <div className="text-muted">
                    {formatDate(o.date)} &middot; {o.salesman?.name}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="font-bold">{formatPaise(o.totalPaise)}</div>
                  <StatusChip status={o.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
