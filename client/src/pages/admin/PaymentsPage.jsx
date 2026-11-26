import React, { useEffect, useState, useCallback } from 'react';
import { DollarSign, TrendingDown, AlertCircle } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { formatDate, formatPaise, rupeesToPaise } from '../../utils/format';

export default function PaymentsPage() {
  const { user } = useAuth();
  const canRecordPayments = ['admin', 'accountant'].includes(user?.role);
  const toast = useToast();
  const [receivables, setReceivables] = useState({ invoices: [], customers: [], totalOutstandingPaise: 0 });
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [invoiceId, setInvoiceId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [mode, setMode] = useState('upi');
  const [referenceNo, setReferenceNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recRes, payRes] = await Promise.all([
        api.get('/payments/receivables'),
        api.get('/payments'),
      ]);
      
      setReceivables(recRes);
      setPayments(payRes.payments || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openInvoices = (receivables.invoices || []).filter((i) => i.outstandingPaise > 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canRecordPayments) {
      toast.error('Your account can view payments but cannot record them');
      return;
    }
    if (!invoiceId || !(Number(amountRupees) > 0)) {
      toast.error('Select an invoice and enter payment amount');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/payments', {
        invoice: invoiceId,
        amountPaise: rupeesToPaise(amountRupees),
        mode,
        referenceNo,
        date,
      });
      toast.success(`Recorded payment ${res.payment.paymentNo}`);
      setInvoiceId('');
      setAmountRupees('');
      setReferenceNo('');
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Calculate payment statistics
  const paidInvoicesCount = (receivables.invoices || []).filter((i) => i.outstandingPaise === 0).length;
  const unpaidInvoicesCount = (receivables.invoices || []).filter(
    (i) => i.outstandingPaise > 0 && i.paidPaise === 0
  ).length;
  const partialInvoicesCount = (receivables.invoices || []).filter(
    (i) => i.outstandingPaise > 0 && i.paidPaise > 0
  ).length;

  const customerCols = [
    { key: 'name', header: 'Customer', accessor: 'customerName', sortable: true },
    { key: 'state', header: 'State', accessor: 'state' },
    { key: 'invoiced', header: 'Invoiced', render: (r) => formatPaise(r.invoicedPaise) },
    { key: 'paid', header: 'Paid', render: (r) => formatPaise(r.paidPaise) },
    {
      key: 'outstanding',
      header: 'Outstanding',
      sortable: true,
      sortValue: (r) => r.outstandingPaise,
      render: (r) => (
        <span className={r.outstandingPaise > 0 ? 'font-bold text-status-warn' : 'text-status-ok'}>
          {formatPaise(r.outstandingPaise)}
        </span>
      ),
    },
    { key: 'b0', header: '0-30d', render: (r) => formatPaise(r.bucket0_30) },
    { key: 'b31', header: '31-60d', render: (r) => formatPaise(r.bucket31_60) },
    { key: 'b61', header: '61-90d', render: (r) => formatPaise(r.bucket61_90) },
    { key: 'b90', header: '90+d', render: (r) => formatPaise(r.bucket90Plus) },
  ];

  const invoiceCols = [
    { key: 'invoiceNo', header: 'Invoice #', accessor: 'invoiceNo', sortable: true },
    { key: 'date', header: 'Date', render: (r) => formatDate(r.date) },
    { key: 'customer', header: 'Customer', accessor: 'customerName' },
    {
      key: 'total',
      header: 'Invoice Total',
      sortable: true,
      sortValue: (r) => r.grandTotalPaise,
      render: (r) => formatPaise(r.grandTotalPaise),
    },
    {
      key: 'paid',
      header: 'Paid',
      render: (r) => <span className="text-status-ok">{formatPaise(r.paidPaise)}</span>,
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      sortable: true,
      sortValue: (r) => r.outstandingPaise,
      render: (r) => (
        <span className={r.outstandingPaise > 0 ? 'font-bold text-status-warn' : 'text-muted'}>
          {formatPaise(r.outstandingPaise)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Payment Status',
      render: (r) => {
        let status = 'unpaid';
        if (r.outstandingPaise === 0) status = 'paid';
        else if (r.paidPaise > 0) status = 'partial';
        return <StatusChip status={status} />;
      },
    },
    {
      key: 'age',
      header: 'Age Bucket',
      render: (r) => <span className="text-xs text-muted">{r.ageBucket}</span>,
    },
  ];

  const paymentCols = [
    { key: 'no', header: 'Receipt #', accessor: 'paymentNo', sortable: true },
    { key: 'date', header: 'Date', render: (r) => formatDate(r.date) },
    { key: 'customer', header: 'Customer', render: (r) => r.customer?.name || '-' },
    { key: 'invoice', header: 'Invoice #', render: (r) => r.invoice?.invoiceNo || '-' },
    { key: 'mode', header: 'Mode', render: (r) => <span className="uppercase text-xs">{r.mode}</span> },
    { key: 'amt', header: 'Amount', render: (r) => <span className="font-semibold">{formatPaise(r.amountPaise)}</span> },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Payments & Receivables</h1>
        <p className="text-sm text-muted">
          Track customer collections, outstanding balances, payment status, and ageing buckets.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-muted">Total Outstanding</div>
              <div className="text-xl font-bold text-status-warn">
                {formatPaise(receivables.totalOutstandingPaise)}
              </div>
            </div>
            <TrendingDown className="h-8 w-8 text-status-warn opacity-20" />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-muted">Unpaid Invoices</div>
              <div className="text-xl font-bold text-status-flag">{unpaidInvoicesCount}</div>
            </div>
            <AlertCircle className="h-8 w-8 text-status-flag opacity-20" />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-muted">Partial Payments</div>
              <div className="text-xl font-bold text-status-warn">{partialInvoicesCount}</div>
            </div>
            <DollarSign className="h-8 w-8 text-status-warn opacity-20" />
          </div>
        </div>

        <div className="card">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-muted">Fully Paid</div>
              <div className="text-xl font-bold text-status-ok">{paidInvoicesCount}</div>
            </div>
            <DollarSign className="h-8 w-8 text-status-ok opacity-20" />
          </div>
        </div>
      </div>

      {/* Payment Recording Form */}
      {canRecordPayments && (
      <form onSubmit={handleSubmit} className="card space-y-4">
        <h2 className="text-base font-bold text-ink">Record Customer Payment</h2>
        
        {loading ? (
          <div className="text-center py-8 text-muted">
            <div className="text-sm">Loading invoices...</div>
          </div>
        ) : openInvoices.length === 0 ? (
          <div className="text-center py-8 bg-green-50 border border-green-200 rounded-input">
            <div className="text-status-ok font-bold text-lg mb-2">All Invoices Paid</div>
            <div className="text-sm text-muted">
              There are no invoices with outstanding balance. All payments are up to date.
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-5">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">
                  Invoice with Outstanding Balance <span className="text-status-flag">*</span>
                </label>
                <select
                  value={invoiceId}
                  onChange={(e) => {
                    setInvoiceId(e.target.value);
                    const found = openInvoices.find((i) => i.invoiceId === e.target.value);
                    if (found && !amountRupees) {
                      setAmountRupees(String(found.outstandingPaise / 100));
                    }
                  }}
                  className="w-full min-h-[44px]"
                  required
                >
                  <option value="">-- Select Invoice to Receive Payment --</option>
                  {openInvoices.map((i) => (
                    <option key={i.invoiceId} value={i.invoiceId}>
                      {i.invoiceNo} · {i.customerName} · Outstanding: {formatPaise(i.outstandingPaise)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Amount (Rs) <span className="text-status-flag">*</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="w-full min-h-[44px]"
                  placeholder="0.00"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Payment Mode <span className="text-status-flag">*</span>
                </label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="w-full min-h-[44px]"
                  required
                >
                  <option value="upi">UPI / Online</option>
                  <option value="bank_transfer">Bank Transfer / NEFT / RTGS</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Payment Date <span className="text-status-flag">*</span>
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  className="w-full min-h-[44px]"
                  required
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="UTR / Cheque / Reference No. (optional)"
                className="w-full sm:w-80 min-h-[44px]"
              />
              <button type="submit" disabled={saving} className="btn-primary min-h-[44px]">
                {saving ? 'Recording...' : 'Record Payment'}
              </button>
            </div>
          </>
        )}
      </form>
      )}

      {/* Invoice-wise Receivables */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Invoice-wise Receivables ({receivables.invoices?.length || 0})</h2>
        <DataTable
          columns={invoiceCols}
          data={receivables.invoices || []}
          loading={loading}
          searchPlaceholder="Search invoices..."
        />
      </div>

      {/* Customer-wise Outstanding */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Customer Outstanding & Ageing</h2>
        <DataTable columns={customerCols} data={receivables.customers || []} loading={loading} searchPlaceholder="Search customers..." />
      </div>

      {/* Payment Receipts */}
      <div className="card space-y-3">
        <h2 className="text-base font-bold text-ink">Payment Receipts ({payments.length})</h2>
        <DataTable columns={paymentCols} data={payments} loading={loading} searchPlaceholder="Search payments..." />
      </div>
    </div>
  );
}
