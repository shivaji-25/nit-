import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Download,
  Share2,
  XCircle,
  Edit2,
  Save,
  X,
  DollarSign,
  FileText,
  Receipt,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDate, formatPaise, rupeesToPaise } from '../../utils/format';

const STATUS_FILTERS = [
  { key: 'all', label: 'All Invoices' },
  { key: 'issued', label: 'Issued' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'cancelled', label: 'Cancelled' },
];

const PAYMENT_FILTERS = [
  { key: 'all', label: 'All Payments' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'partial', label: 'Partial' },
  { key: 'paid', label: 'Paid' },
];

export default function InvoicesPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canManageInvoices = user?.role === 'admin';
  const canRecordPayments = ['admin', 'accountant'].includes(user?.role);

  const [invoices, setInvoices] = useState([]);
  const [creditNotes, setCreditNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [payments, setPayments] = useState([]);
  const [cancelReason, setCancelReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Edit mode state
  const [isEditing, setIsEditing] = useState(false);
  const [editLines, setEditLines] = useState([]);
  const [editPlaceOfSupply, setEditPlaceOfSupply] = useState('');

  // Payment recording state
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('upi');
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.append('from', dateFrom);
      if (dateTo) params.append('to', dateTo);
      const qs = params.toString() ? `?${params.toString()}` : '';

      const [res, cnRes] = await Promise.all([
        api.get(`/invoices${qs}`),
        api.get(`/invoices/credit-notes${qs}`),
      ]);
      const freshInvoices = res.invoices || [];
      setInvoices(freshInvoices);
      setCreditNotes(cnRes.creditNotes || []);
      if (selected) {
        const fresh = freshInvoices.find((i) => i._id === selected._id);
        if (fresh) setSelected(fresh);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast, selected?._id, dateFrom, dateTo]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const loadInvoiceDetails = async (inv) => {
    try {
      const res = await api.get(`/invoices/${inv._id}`);
      setSelected(res.invoice);
      setPayments(res.payments || []);
      setCancelReason('');
      setIsEditing(false);
      setShowPaymentForm(false);

      setEditLines(
        (res.invoice.lines || []).map((l) => ({
          product: l.product,
          productName: l.productName,
          hsn: l.hsn,
          qtyPackets: l.qtyPackets,
          rateRupees: String((Number(l.ratePaise || 0) / 100).toFixed(2)),
          gstRate: l.gstRate,
        }))
      );
      setEditPlaceOfSupply(res.invoice.placeOfSupply);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDownloadPdf = async (inv) => {
    try {
      const safe = inv.invoiceNo.replace(/[^\w.-]/g, '_');
      await api.download(`/invoices/${inv._id}/pdf`, `Invoice_${safe}.pdf`);
      toast.success('Invoice PDF downloaded');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDownloadCnPdf = async (cn) => {
    if (!cn?._id) return;
    try {
      const safe = (cn.creditNoteNo || 'CN').replace(/[^\w.-]/g, '_');
      await api.download(`/invoices/credit-notes/${cn._id}/pdf`, `CreditNote_${safe}.pdf`);
      toast.success('Credit Note PDF downloaded');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const buildWhatsappUrl = (inv) => {
    const items = (inv.lines || [])
      .map((l) => `${l.productName} x ${l.qtyPackets} pkts`)
      .join(', ');
    const msg = `Tax Invoice ${inv.invoiceNo} for ${inv.customerName}\nItems: ${items}\nTaxable: ${formatPaise(
      inv.taxableTotalPaise
    )}\nTotal: ${formatPaise(inv.grandTotalPaise)}\nThank you for your business!`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      toast.error('Cancellation reason is required to issue a credit note');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post(`/invoices/${selected._id}/cancel`, {
        reason: cancelReason,
      });
      toast.success(
        `Cancelled via Credit Note ${res.invoice.creditNote?.creditNoteNo || ''}`
      );
      setCancelReason('');
      await loadInvoices();
      await loadInvoiceDetails(res.invoice);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStartEdit = () => {
    if (selected.status !== 'issued') {
      toast.error('Can only edit invoices in "issued" status');
      return;
    }
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setEditLines(
      (selected.lines || []).map((l) => ({
        product: l.product,
        productName: l.productName,
        hsn: l.hsn,
        qtyPackets: l.qtyPackets,
        rateRupees: String((Number(l.ratePaise || 0) / 100).toFixed(2)),
        gstRate: l.gstRate,
      }))
    );
    setEditPlaceOfSupply(selected.placeOfSupply);
  };

  const handleSaveEdit = async () => {
    for (let i = 0; i < editLines.length; i++) {
      const l = editLines[i];
      if (!(Number(l.qtyPackets) > 0)) {
        toast.error(`Line ${i + 1}: Quantity must be greater than zero`);
        return;
      }
      if (!(Number(l.rateRupees) >= 0)) {
        toast.error(`Line ${i + 1}: Rate must be non-negative`);
        return;
      }
    }

    setBusy(true);
    try {
      const res = await api.put(`/invoices/${selected._id}`, {
        lines: editLines.map((l) => ({
          product: l.product,
          qtyPackets: Number(l.qtyPackets),
          ratePaise: rupeesToPaise(l.rateRupees),
        })),
        placeOfSupply: editPlaceOfSupply,
        reason: 'Invoice updated from admin panel',
      });
      toast.success('Invoice updated successfully');
      setIsEditing(false);
      await loadInvoices();
      await loadInvoiceDetails(res.invoice);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!(Number(paymentAmount) > 0)) {
      toast.error('Enter a valid payment amount');
      return;
    }

    setBusy(true);
    try {
      const res = await api.post('/payments', {
        invoice: selected._id,
        amountPaise: rupeesToPaise(paymentAmount),
        mode: paymentMode,
        referenceNo: paymentRef,
        date: paymentDate,
      });
      toast.success(`Payment recorded: ${res.payment.paymentNo}`);
      setShowPaymentForm(false);
      setPaymentAmount('');
      setPaymentRef('');
      await loadInvoices();
      await loadInvoiceDetails(selected);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const countsByStatus = useMemo(() => {
    const counts = { all: invoices.length, issued: 0, dispatched: 0, cancelled: 0 };
    for (const inv of invoices) {
      counts[inv.status] = (counts[inv.status] || 0) + 1;
    }
    return counts;
  }, [invoices]);

  const countsByPayment = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'cancelled');
    const counts = { all: active.length, unpaid: 0, partial: 0, paid: 0 };
    for (const inv of active) {
      const st = inv.paymentStatus || 'unpaid';
      counts[st] = (counts[st] || 0) + 1;
    }
    return counts;
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (paymentFilter !== 'all') {
        if (inv.status === 'cancelled') return false;
        if ((inv.paymentStatus || 'unpaid') !== paymentFilter) return false;
      }
      return true;
    });
  }, [invoices, statusFilter, paymentFilter]);

  const kpis = useMemo(() => {
    const active = invoices.filter((i) => i.status !== 'cancelled');
    const totalInvoicedPaise = active.reduce((s, i) => s + (i.grandTotalPaise || 0), 0);
    const totalCollectedPaise = active.reduce((s, i) => s + (i.paidAmountPaise || 0), 0);
    const totalOutstandingPaise = active.reduce((s, i) => s + (i.outstandingPaise || 0), 0);
    const totalCnPaise = creditNotes.reduce((s, c) => s + (c.grandTotalPaise || 0), 0);
    return {
      activeCount: active.length,
      totalInvoicedPaise,
      totalCollectedPaise,
      totalOutstandingPaise,
      totalCnPaise,
    };
  }, [invoices, creditNotes]);

  const columns = [
    { key: 'invoiceNo', header: 'Invoice #', accessor: 'invoiceNo', sortable: true },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => formatDate(r.date),
    },
    { key: 'customer', header: 'Customer', accessor: 'customerName', sortable: true },
    {
      key: 'taxType',
      header: 'GST Type',
      render: (r) => (r.taxType === 'IGST' ? 'IGST' : 'CGST + SGST'),
    },
    {
      key: 'total',
      header: 'Grand Total',
      sortable: true,
      sortValue: (r) => r.grandTotalPaise,
      render: (r) => <span className="font-semibold">{formatPaise(r.grandTotalPaise)}</span>,
    },
    {
      key: 'payment',
      header: 'Payment',
      render: (r) =>
        r.status === 'cancelled' ? (
          <span className="text-xs text-muted">Voided by CN</span>
        ) : (
          <div className="text-xs">
            <StatusChip status={r.paymentStatus || 'unpaid'} />
            {r.outstandingPaise > 0 && (
              <div className="mt-1 text-status-warn font-medium">
                Due: {formatPaise(r.outstandingPaise)}
              </div>
            )}
          </div>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusChip status={r.status} />,
    },
  ];

  const creditNoteCols = [
    {
      key: 'cnNo',
      header: 'Credit Note #',
      accessor: 'creditNoteNo',
      sortable: true,
      render: (r) => <span className="font-semibold text-status-flag">{r.creditNoteNo}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: (r) => new Date(r.date).getTime(),
      render: (r) => formatDate(r.date),
    },
    {
      key: 'invoiceNo',
      header: 'Original Invoice',
      searchValue: (r) => r.invoice?.invoiceNo || '',
      render: (r) => r.invoice?.invoiceNo || '-',
    },
    {
      key: 'customer',
      header: 'Customer',
      searchValue: (r) => r.customer?.name || '',
      render: (r) => r.customer?.name || '-',
    },
    { key: 'reason', header: 'Reason', accessor: 'reason' },
    {
      key: 'total',
      header: 'Total Reversed',
      sortable: true,
      sortValue: (r) => r.grandTotalPaise,
      render: (r) => <span className="font-semibold">{formatPaise(r.grandTotalPaise)}</span>,
    },
    {
      key: 'stockReturned',
      header: 'Stock Returned',
      render: (r) => (r.stockReturned ? 'Yes' : 'No'),
    },
    {
      key: 'actions',
      header: 'PDF',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDownloadCnPdf(r);
          }}
          className="btn-secondary px-2 py-1 text-xs"
          title="Download Credit Note PDF"
        >
          <Download className="h-3.5 w-3.5" /> PDF
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">GST Invoices & Credit Notes</h1>
        <p className="text-sm text-muted">
          Posted invoices are never deleted; cancel via Credit Note when needed.
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Active Invoiced ({kpis.activeCount})</div>
            <div className="text-xl font-bold text-ink">{formatPaise(kpis.totalInvoicedPaise)}</div>
          </div>
          <Receipt className="h-7 w-7 text-primary opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Total Collected</div>
            <div className="text-xl font-bold text-status-ok">{formatPaise(kpis.totalCollectedPaise)}</div>
          </div>
          <CheckCircle2 className="h-7 w-7 text-status-ok opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Pending Dues</div>
            <div className="text-xl font-bold text-status-warn">{formatPaise(kpis.totalOutstandingPaise)}</div>
          </div>
          <AlertCircle className="h-7 w-7 text-status-warn opacity-25" />
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <div className="text-xs text-muted">Credit Notes ({creditNotes.length})</div>
            <div className="text-xl font-bold text-status-flag">{formatPaise(kpis.totalCnPaise)}</div>
          </div>
          <XCircle className="h-7 w-7 text-status-flag opacity-25" />
        </div>
      </div>

      {/* Filters */}
      <div className="card space-y-4">
        <div>
          <h3 className="text-xs font-semibold text-muted mb-2">Invoice Status</h3>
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
        </div>

        <div>
          <h3 className="text-xs font-semibold text-muted mb-2">Payment Status (Active Invoices)</h3>
          <div className="flex flex-wrap gap-2">
            {PAYMENT_FILTERS.map((f) => {
              const count = countsByPayment[f.key] || 0;
              const active = paymentFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setPaymentFilter(f.key)}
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
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-muted mb-1">From Date</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted mb-1">To Date</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="text-sm"
            />
          </div>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="btn-secondary text-xs"
            >
              Clear Dates
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <DataTable
          columns={columns}
          data={filteredInvoices}
          loading={loading}
          onRowClick={(r) => loadInvoiceDetails(r)}
          searchPlaceholder="Search invoice # or customer..."
        />
      </div>

      {selected && (
        <div className="card space-y-4 border-primary/25">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Invoice {selected.invoiceNo} &middot; {selected.customerName}
              </h2>
              <p className="text-xs text-muted">
                Place of Supply: {selected.placeOfSupply} &middot; Customer GSTIN:{' '}
                {selected.customerGstin || 'Unregistered'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={selected.status} />
              {selected.status !== 'cancelled' && (
                <StatusChip status={selected.paymentStatus || 'unpaid'} />
              )}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="btn-secondary px-2.5 py-1 text-xs"
              >
                <X className="h-4 w-4" /> Close
              </button>
            </div>
          </div>

          {/* Payment Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-gray-50 rounded-input">
            <div>
              <div className="text-xs text-muted">Total Amount</div>
              <div className="text-base font-bold text-ink">
                {formatPaise(selected.grandTotalPaise)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Paid</div>
              <div className="text-base font-bold text-status-ok">
                {formatPaise(selected.paidAmountPaise || 0)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Outstanding</div>
              <div
                className={`text-base font-bold ${
                  selected.status !== 'cancelled' && (selected.outstandingPaise || 0) > 0
                    ? 'text-status-warn'
                    : 'text-status-ok'
                }`}
              >
                {selected.status === 'cancelled'
                  ? 'Rs 0.00 (Voided)'
                  : formatPaise(selected.outstandingPaise || 0)}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadPdf(selected)}
              className="btn-secondary text-xs"
            >
              <Download className="h-4 w-4" /> Download Invoice PDF
            </button>
            {selected.creditNote && (
              <button
                type="button"
                onClick={() => handleDownloadCnPdf(selected.creditNote)}
                className="btn-secondary text-xs text-status-flag"
              >
                <Download className="h-4 w-4" /> Download Credit Note PDF
              </button>
            )}
            <a
              href={buildWhatsappUrl(selected)}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary text-xs text-primary"
            >
              <Share2 className="h-4 w-4" /> WhatsApp
            </a>
            {canManageInvoices && selected.status === 'issued' && !isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="btn-secondary text-xs"
              >
                <Edit2 className="h-4 w-4" /> Edit Invoice
              </button>
            )}
            {canRecordPayments &&
              selected.status !== 'cancelled' &&
              selected.outstandingPaise > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPaymentForm(!showPaymentForm);
                    setPaymentAmount(String((selected.outstandingPaise || 0) / 100));
                  }}
                  className="btn-primary text-xs"
                >
                  <DollarSign className="h-4 w-4" /> Record Payment
                </button>
              )}
          </div>

          {/* Payment Form */}
          {showPaymentForm && (
            <form
              onSubmit={handleRecordPayment}
              className="p-4 bg-blue-50 border border-blue-200 rounded-input space-y-3"
            >
              <h3 className="text-sm font-bold text-ink">Record Payment</h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Amount (Rs) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="w-full text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Mode *</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    className="w-full text-sm"
                  >
                    <option value="upi">UPI</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cash">Cash</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Date *</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted mb-1">Reference</label>
                  <input
                    type="text"
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="UTR/Cheque #"
                    className="w-full text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="btn-primary text-xs">
                  <Save className="h-4 w-4" /> Save Payment
                </button>
                <button
                  type="button"
                  onClick={() => setShowPaymentForm(false)}
                  className="btn-secondary text-xs"
                >
                  <X className="h-4 w-4" /> Cancel
                </button>
              </div>
            </form>
          )}

          {/* Payment History */}
          {payments.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <FileText className="h-4 w-4" /> Payment History ({payments.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-gray-50 text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2 text-left">Receipt #</th>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Mode</th>
                      <th className="px-3 py-2 text-left">Reference</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {payments.map((p) => (
                      <tr key={p._id}>
                        <td className="px-3 py-2 font-medium">{p.paymentNo}</td>
                        <td className="px-3 py-2">{formatDate(p.date)}</td>
                        <td className="px-3 py-2 uppercase text-xs">{p.mode}</td>
                        <td className="px-3 py-2 text-muted">{p.referenceNo || '-'}</td>
                        <td className="px-3 py-2 text-right font-semibold text-status-ok">
                          {formatPaise(p.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Invoice Lines */}
          <div className="overflow-x-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-ink">Invoice Items</h3>
              {isEditing && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveEdit}
                    className="btn-primary text-xs"
                  >
                    <Save className="h-4 w-4" /> Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="btn-secondary text-xs"
                  >
                    <X className="h-4 w-4" /> Cancel
                  </button>
                </div>
              )}
            </div>

            {isEditing && (
              <div className="mb-3 p-3 bg-yellow-50 border border-yellow-200 rounded">
                <label className="block text-xs font-medium text-muted mb-1">
                  Place of Supply (recalculates CGST+SGST vs IGST)
                </label>
                <input
                  type="text"
                  value={editPlaceOfSupply}
                  onChange={(e) => setEditPlaceOfSupply(e.target.value)}
                  className="text-sm w-64"
                  placeholder="e.g., Karnataka"
                />
              </div>
            )}

            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 text-left">Item</th>
                  <th className="px-3 py-2 text-left">HSN</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">{isEditing ? 'Rate (Rs)' : 'Rate'}</th>
                  <th className="px-3 py-2 text-right">Taxable</th>
                  <th className="px-3 py-2 text-right">CGST</th>
                  <th className="px-3 py-2 text-right">SGST</th>
                  <th className="px-3 py-2 text-right">IGST</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {isEditing ? (
                  editLines.map((l, idx) => {
                    const rateP = rupeesToPaise(l.rateRupees);
                    const taxable = Number(l.qtyPackets || 0) * rateP;
                    const gstAmount = Math.round(taxable * (l.gstRate / 100));
                    const lineTotal = taxable + gstAmount;

                    return (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium">{l.productName}</td>
                        <td className="px-3 py-2">{l.hsn}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="1"
                            value={l.qtyPackets}
                            onChange={(e) =>
                              setEditLines(
                                editLines.map((row, i) =>
                                  i === idx ? { ...row, qtyPackets: Number(e.target.value) } : row
                                )
                              )
                            }
                            className="w-20 text-right text-sm"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={l.rateRupees}
                            onChange={(e) =>
                              setEditLines(
                                editLines.map((row, i) =>
                                  i === idx ? { ...row, rateRupees: e.target.value } : row
                                )
                              )
                            }
                            className="w-24 text-right text-sm"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">{formatPaise(taxable)}</td>
                        <td className="px-3 py-2 text-right text-muted">-</td>
                        <td className="px-3 py-2 text-right text-muted">-</td>
                        <td className="px-3 py-2 text-right text-muted">-</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatPaise(lineTotal)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  (selected.lines || []).map((l, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium">{l.productName}</td>
                      <td className="px-3 py-2">{l.hsn}</td>
                      <td className="px-3 py-2 text-right">{l.qtyPackets}</td>
                      <td className="px-3 py-2 text-right">{formatPaise(l.ratePaise)}</td>
                      <td className="px-3 py-2 text-right">{formatPaise(l.taxablePaise)}</td>
                      <td className="px-3 py-2 text-right">{formatPaise(l.cgstPaise)}</td>
                      <td className="px-3 py-2 text-right">{formatPaise(l.sgstPaise)}</td>
                      <td className="px-3 py-2 text-right">{formatPaise(l.igstPaise)}</td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {formatPaise(l.lineTotalPaise)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-between gap-4 border-t border-gray-100 pt-3">
            {canManageInvoices && selected.status !== 'cancelled' ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Credit note cancellation reason"
                  className="w-64 text-sm"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCancel}
                  className="btn-danger text-xs"
                >
                  <XCircle className="h-4 w-4" /> Cancel via Credit Note
                </button>
              </div>
            ) : selected.status === 'cancelled' ? (
              <div className="text-sm font-medium text-status-flag">
                Cancelled via Credit Note {selected.creditNote?.creditNoteNo} —{' '}
                {selected.creditNote?.reason}
              </div>
            ) : (
              <div className="text-xs text-muted">Read-only invoice view</div>
            )}
            <div className="text-right text-sm space-y-1 ml-auto">
              <div>Taxable: {formatPaise(selected.taxableTotalPaise)}</div>
              {selected.taxType === 'CGST_SGST' ? (
                <div>
                  CGST: {formatPaise(selected.cgstTotalPaise)} &middot; SGST:{' '}
                  {formatPaise(selected.sgstTotalPaise)}
                </div>
              ) : (
                <div>IGST: {formatPaise(selected.igstTotalPaise)}</div>
              )}
              <div className="text-base font-bold text-ink">
                Grand Total: {formatPaise(selected.grandTotalPaise)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Credit Notes Register */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">
          Issued Credit Notes ({creditNotes.length})
        </h2>
        <DataTable
          columns={creditNoteCols}
          data={creditNotes}
          loading={loading}
          onRowClick={(cn) => {
            if (cn.invoice?._id) loadInvoiceDetails({ _id: cn.invoice._id });
          }}
          emptyMessage="No credit notes issued in selected period."
          searchPlaceholder="Search credit note #, invoice #, customer, or reason..."
        />
      </div>
    </div>
  );
}
