import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { ShieldCheck, FileText, ClipboardList, Factory, X, Code } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDateTime, formatPaise } from '../../utils/format';

const ENTITY_FILTERS = [
  { key: 'all', label: 'All Entities' },
  { key: 'Invoice', label: 'Invoices' },
  { key: 'Order', label: 'Orders' },
  { key: 'ProductionRun', label: 'Production Runs' },
];

const FIELD_LABELS = {
  totalPaise: 'Order Total',
  grandTotalPaise: 'Invoice Grand Total',
  placeOfSupply: 'Place of Supply',
  status: 'Status',
  dispatchedAt: 'Dispatched At',
  creditNoteNo: 'Credit Note #',
  labourPaise: 'Labour Overhead',
  powerGasPaise: 'Power & Gas Overhead',
  totalCostPaise: 'Total Batch Cost',
  costPerPacketPaise: 'Cost Per Packet',
  notes: 'Notes',
};

function formatFieldValue(key, val) {
  if (val === null || val === undefined || val === '') return '-';
  if (key.endsWith('Paise') && typeof val === 'number') return formatPaise(val);
  if (key.endsWith('At') || (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(val))) {
    return formatDateTime(val);
  }
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

function summarizeAuditChange(log) {
  if (log.reason && log.reason.trim()) return log.reason;
  const b = log.before || {};
  const a = log.after || {};

  if (log.entityType === 'Order' && b.totalPaise !== undefined && a.totalPaise !== undefined) {
    if (b.totalPaise !== a.totalPaise) {
      return `Total: ${formatPaise(b.totalPaise)} -> ${formatPaise(a.totalPaise)}`;
    }
    return `Order lines reviewed (${(a.lines || []).length} line(s))`;
  }
  if (log.entityType === 'Invoice') {
    if (log.action === 'dispatch') return `Status: ${b.status || 'issued'} -> dispatched`;
    if (log.action === 'cancel') return `Cancelled via Credit Note ${a.creditNoteNo || ''}`;
    if (b.grandTotalPaise !== undefined && a.grandTotalPaise !== undefined) {
      return `Total: ${formatPaise(b.grandTotalPaise)} -> ${formatPaise(a.grandTotalPaise)}`;
    }
  }
  if (log.entityType === 'ProductionRun' && a.costPerPacketPaise !== undefined) {
    return `Cost/Pkt: ${formatPaise(b.costPerPacketPaise || 0)} -> ${formatPaise(a.costPerPacketPaise)}`;
  }
  return `${log.entityType} ${log.action}`;
}

function SnapshotCard({ title, snapshot, compareWith, variant }) {
  if (!snapshot || typeof snapshot !== 'object') {
    return (
      <div className="rounded-input border border-gray-200 bg-canvas p-4 text-xs text-muted">
        <div className="mb-2 font-semibold text-ink">{title}</div>
        <div>No snapshot recorded.</div>
      </div>
    );
  }

  const scalarKeys = Object.keys(snapshot).filter((k) => k !== 'lines');
  const lines = Array.isArray(snapshot.lines) ? snapshot.lines : null;
  const otherLines = Array.isArray(compareWith?.lines) ? compareWith.lines : [];

  const highlightClass =
    variant === 'after'
      ? 'bg-green-50 text-status-ok font-semibold'
      : 'bg-amber-50 text-status-warn font-medium';

  return (
    <div className="rounded-input border border-gray-200 bg-white overflow-hidden">
      <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-ink">
        {title}
      </div>
      <div className="p-3 space-y-3 text-xs">
        {lines && (
          <div className="overflow-x-auto rounded border border-gray-100">
            <table className="min-w-full divide-y divide-gray-100">
              <thead className="bg-gray-50 text-[11px] text-muted">
                <tr>
                  <th className="px-2.5 py-1.5 text-left">Product</th>
                  <th className="px-2.5 py-1.5 text-right">Qty</th>
                  <th className="px-2.5 py-1.5 text-right">Rate</th>
                  <th className="px-2.5 py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-2.5 py-2 text-center text-muted">
                      No line items
                    </td>
                  </tr>
                ) : (
                  lines.map((l, idx) => {
                    const rate = l.ratePaise ?? l.pricePaise ?? 0;
                    const qtyText = l.unit ? `${l.qty ?? l.qtyPackets} ${l.unit}` : `${l.qtyPackets} pkt`;
                    const matchingOther = otherLines[idx];
                    const changed =
                      compareWith &&
                      (!matchingOther ||
                        matchingOther.productName !== l.productName ||
                        matchingOther.qtyPackets !== l.qtyPackets ||
                        (matchingOther.ratePaise ?? matchingOther.pricePaise) !== rate ||
                        matchingOther.lineTotalPaise !== l.lineTotalPaise);
                    return (
                      <tr key={idx} className={changed ? highlightClass : ''}>
                        <td className="px-2.5 py-1.5 font-medium text-ink">{l.productName || 'Item'}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{qtyText}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap">{formatPaise(rate)}</td>
                        <td className="px-2.5 py-1.5 text-right whitespace-nowrap font-medium">
                          {formatPaise(l.lineTotalPaise || 0)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {scalarKeys.length > 0 && (
          <dl className="divide-y divide-gray-100 rounded border border-gray-100">
            {scalarKeys.map((k) => {
              const val = snapshot[k];
              const otherVal = compareWith ? compareWith[k] : val;
              const isChanged =
                compareWith && JSON.stringify(val) !== JSON.stringify(otherVal);
              const label =
                FIELD_LABELS[k] ||
                k
                  .replace(/Paise$/, '')
                  .replace(/([A-Z])/g, ' $1')
                  .replace(/^./, (s) => s.toUpperCase());

              return (
                <div
                  key={k}
                  className={`flex items-center justify-between gap-3 px-2.5 py-1.5 ${
                    isChanged ? highlightClass : ''
                  }`}
                >
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-medium text-ink">
                    {formatFieldValue(k, val)}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </div>
    </div>
  );
}

export default function AuditLogPage() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [entityFilter, setEntityFilter] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (entityFilter !== 'all') params.set('entityType', entityFilter);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get(`/audit-logs${qs}`);
      setLogs(res.logs || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [entityFilter, from, to, toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const counts = useMemo(() => {
    return {
      total: logs.length,
      Invoice: logs.filter((l) => l.entityType === 'Invoice').length,
      Order: logs.filter((l) => l.entityType === 'Order').length,
      ProductionRun: logs.filter((l) => l.entityType === 'ProductionRun').length,
    };
  }, [logs]);

  const columns = [
    {
      key: 'time',
      header: 'Timestamp',
      sortable: true,
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => <span className="whitespace-nowrap">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: 'entity',
      header: 'Entity / Doc #',
      accessor: 'entityType',
      sortable: true,
      searchValue: (r) => `${r.entityType || ''} ${r.entityLabel || ''} ${r.entityId || ''}`,
      render: (r) => (
        <div>
          <span className="font-semibold text-ink">{r.entityType}</span>
          <div className="text-xs text-muted">{r.entityLabel || String(r.entityId).slice(-6)}</div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      accessor: 'action',
      sortable: true,
      render: (r) => {
        const statusMap = {
          cancel: 'cancelled',
          dispatch: 'dispatched',
          update: 'partial',
        };
        return <StatusChip status={statusMap[r.action] || 'issued'} label={r.action} />;
      },
    },
    {
      key: 'user',
      header: 'Changed By',
      sortable: true,
      sortValue: (r) => r.userId?.name || '',
      searchValue: (r) =>
        `${r.userId?.name || ''} ${r.userId?.role || ''} ${r.userId?.email || ''}`,
      render: (r) => (
        <div>
          <span className="font-medium text-ink">{r.userId?.name || 'System'}</span>
          {r.userId?.role && (
            <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] capitalize text-muted">
              {r.userId.role}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'summary',
      header: 'Change Summary / Reason',
      searchValue: (r) => `${r.reason || ''} ${summarizeAuditChange(r)}`,
      render: (r) => <span className="text-xs text-gray-700">{summarizeAuditChange(r)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Immutable Audit Trail</h1>
          <p className="text-sm text-muted">
            Before/after snapshots for edits to invoices, orders, production runs, and credit note cancellations.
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
            <div className="text-xs text-muted">Total Audit Events</div>
            <div className="text-xl font-bold text-ink">{counts.total}</div>
          </div>
          <ShieldCheck className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Invoice & CN Events</div>
            <div className="text-xl font-bold text-ink">{counts.Invoice}</div>
          </div>
          <FileText className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Order Modifications</div>
            <div className="text-xl font-bold text-ink">{counts.Order}</div>
          </div>
          <ClipboardList className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Production Cost Edits</div>
            <div className="text-xl font-bold text-ink">{counts.ProductionRun}</div>
          </div>
          <Factory className="h-7 w-7 text-primary opacity-25" />
        </div>
      </div>

      {/* Entity Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {ENTITY_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setEntityFilter(f.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
              entityFilter === f.key
                ? 'bg-primary text-white shadow-sm'
                : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          data={logs}
          loading={loading}
          onRowClick={(row) => {
            setSelected(row);
            setShowRawJson(false);
          }}
          searchPlaceholder="Search doc #, entity, action, reason, or user..."
        />
      </div>

      {selected && (
        <div className="card space-y-4 border-primary/25">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">
                {selected.entityType} ({selected.entityLabel || selected.entityId}) &middot;{' '}
                <span className="uppercase">{selected.action}</span>
              </h2>
              <p className="text-xs text-muted">
                Changed by {selected.userId?.name || 'System'} ({selected.userId?.email || '-'}) on{' '}
                {formatDateTime(selected.createdAt)}
              </p>
              <p className="mt-1 text-xs font-medium text-ink">
                Summary: {summarizeAuditChange(selected)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <Code className="h-3.5 w-3.5" /> {showRawJson ? 'Formatted View' : 'Raw JSON'}
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <X className="h-4 w-4" /> Close
              </button>
            </div>
          </div>

          {showRawJson ? (
            <div className="grid gap-4 sm:grid-cols-2 text-xs">
              <div>
                <div className="mb-1 font-semibold text-muted">Before Snapshot (Raw)</div>
                <pre className="max-h-80 overflow-auto rounded-input bg-canvas p-3">
                  {selected.before ? JSON.stringify(selected.before, null, 2) : 'No previous snapshot'}
                </pre>
              </div>
              <div>
                <div className="mb-1 font-semibold text-muted">After Snapshot (Raw)</div>
                <pre className="max-h-80 overflow-auto rounded-input bg-canvas p-3">
                  {selected.after ? JSON.stringify(selected.after, null, 2) : 'No updated snapshot'}
                </pre>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <SnapshotCard
                title="Before Snapshot"
                snapshot={selected.before}
                compareWith={selected.after}
                variant="before"
              />
              <SnapshotCard
                title="After Snapshot"
                snapshot={selected.after}
                compareWith={selected.before}
                variant="after"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
