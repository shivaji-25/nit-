import React, { useEffect, useState, useCallback, useRef } from 'react';
import { FileSpreadsheet, FileText, Download } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatPaise } from '../../utils/format';

const REPORT_CARDS = [
  { key: 'business-summary', label: 'Business Overview', desc: 'Sales, purchases, production, collections & dues' },
  { key: 'sales-register', label: 'Sales Register', desc: 'All GST invoices & statuses' },
  { key: 'customer-sales', label: 'Customer-wise Sales', desc: 'Revenue & packets per buyer' },
  { key: 'product-sales', label: 'Product-wise Sales', desc: 'SKU quantity & tax totals' },
  { key: 'gst-summary', label: 'GST Summary (GSTR-1 / 3B)', desc: 'HSN summary, B2B/B2C & credit notes' },
  { key: 'purchase-register', label: 'Purchase Register', desc: 'Raw & packaging receipts' },
  { key: 'stock-summary', label: 'Stock Summary', desc: 'Raw, packaging & finished valuation' },
  { key: 'stock-ledger', label: 'Stock Ledger', desc: 'Chronological movement audit trail' },
  { key: 'production-report', label: 'Production & Variance', desc: 'Yield, wastage, flags & unit cost' },
  { key: 'collections-ageing', label: 'Collections & Ageing', desc: '0-30, 31-60, 61-90, 90+ dues' },
  { key: 'credit-notes', label: 'Credit Notes Register', desc: 'Cancelled invoices & GST reversals' },
];

export default function ReportsHubPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [activeType, setActiveType] = useState('business-summary');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const reportRequestId = useRef(0);

  const buildQs = useCallback(
    (format) => {
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      if (format) p.set('format', format);
      return p.toString();
    },
    [from, to]
  );

  const loadReport = useCallback(async () => {
    const requestId = ++reportRequestId.current;
    setLoading(true);
    setReport(null);
    try {
      const qs = buildQs('json');
      const data = await api.get(`/reports/${activeType}?${qs}`);
      if (requestId === reportRequestId.current) setReport(data);
    } catch (err) {
      if (requestId === reportRequestId.current) toast.error(err.message);
    } finally {
      if (requestId === reportRequestId.current) setLoading(false);
    }
  }, [activeType, buildQs, toast]);

  useEffect(() => {
    loadReport();
    return () => {
      reportRequestId.current += 1;
    };
  }, [loadReport]);

  const handleExport = async (format) => {
    try {
      const qs = buildQs(format);
      await api.download(`/reports/${activeType}?${qs}`, `${activeType}.${format}`);
      toast.success(`Exported ${format.toUpperCase()}`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">
            {user?.role === 'admin' ? 'Admin Reports Hub' : 'Accountant Reports Hub'} (Read-Only)
          </h1>
          <p className="text-sm text-muted">
            Statutory GST summaries, registers, stock valuation, variance, and ageing reports.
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_CARDS.map((c) => {
          const active = c.key === activeType;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => setActiveType(c.key)}
              className={`card text-left transition ${
                active
                  ? 'border-primary ring-2 ring-primary/20 bg-primary-light/30'
                  : 'hover:border-gray-300'
              }`}
            >
              <div className="font-bold text-ink">{c.label}</div>
              <div className="mt-0.5 text-xs text-muted">{c.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">{report?.title || 'Report'}</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="btn-secondary text-xs"
            >
              <FileSpreadsheet className="h-4 w-4 text-primary" /> Export Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="btn-secondary text-xs"
            >
              <Download className="h-4 w-4" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="btn-secondary text-xs"
            >
              <FileText className="h-4 w-4 text-status-flag" /> Export PDF
            </button>
          </div>
        </div>

        {report?.gstr3b && (
          <div className="grid gap-3 sm:grid-cols-6 rounded-input bg-canvas p-3 text-xs">
            <div>
              <div className="text-muted">B2B / B2C Invoices</div>
              <div className="font-bold">
                {report.gstr3b.b2bCount} B2B / {report.gstr3b.b2cCount} B2C
              </div>
            </div>
            <div>
              <div className="text-muted">Intra-State Taxable</div>
              <div className="font-bold">{formatPaise(report.gstr3b.intraTaxablePaise)}</div>
            </div>
            <div>
              <div className="text-muted">Inter-State Taxable</div>
              <div className="font-bold">{formatPaise(report.gstr3b.interTaxablePaise)}</div>
            </div>
            <div>
              <div className="text-muted">CGST + SGST</div>
              <div className="font-bold">
                {formatPaise(report.gstr3b.cgstPaise + report.gstr3b.sgstPaise)}
              </div>
            </div>
            <div>
              <div className="text-muted">IGST</div>
              <div className="font-bold">{formatPaise(report.gstr3b.igstPaise)}</div>
            </div>
            <div>
              <div className="text-muted">Credit Notes ({report.gstr3b.creditNoteCount})</div>
              <div className="font-bold text-status-flag">
                {formatPaise(report.gstr3b.creditNoteTotalPaise)}
              </div>
            </div>
          </div>
        )}

        {report?.summary && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 rounded-input bg-canvas p-3 text-xs">
            {report.summary.map((item) => (
              <div key={item.label}>
                <div className="text-muted">{item.label}</div>
                <div className="font-bold">{formatPaise(item.valuePaise)}</div>
                <div className="mt-0.5 text-[11px] text-muted">{item.detail}</div>
              </div>
            ))}
          </div>
        )}

        {report?.totalOutstandingPaise !== undefined && (
          <div className="grid gap-3 sm:grid-cols-3 rounded-input bg-canvas p-3 text-xs">
            <div>
              <div className="text-muted">Total Outstanding Dues</div>
              <div className="font-bold text-status-warn">{formatPaise(report.totalOutstandingPaise)}</div>
            </div>
            <div>
              <div className="text-muted">Collections in Period ({report.collectionsCount || 0} receipts)</div>
              <div className="font-bold text-status-ok">{formatPaise(report.collectionsTotalPaise || 0)}</div>
            </div>
            <div>
              <div className="text-muted">Customers with Outstanding</div>
              <div className="font-bold">
                {(report.rows || []).filter((r) => r.outstandingRupees > 0).length} of {(report.rows || []).length}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-sm text-muted">Generating report...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-xs">
              <thead className="bg-gray-50 text-muted">
                <tr>
                  {(report?.columns || []).map((col) => (
                    <th key={col.key} className="px-3 py-2 text-left font-semibold uppercase">
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(report?.rows || []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={(report?.columns || []).length || 1}
                      className="px-3 py-8 text-center text-muted"
                    >
                      No records for selected period.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      {report.columns.map((col) => (
                        <td key={col.key} className="px-3 py-2 whitespace-nowrap">
                          {row[col.key]}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
