import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function SettingsPage() {
  const toast = useToast();
  const [form, setForm] = useState({
    companyName: '',
    factoryState: 'Tamil Nadu',
    factoryGstin: '',
    factoryAddress: '',
    companyPhone: '',
    companyEmail: '',
    invoiceFooter: 'Thank you for your business.',
    varianceTolerancePct: 3,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get('/settings')
      .then((d) => {
        if (d.settings) setForm(d.settings);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put('/settings', {
        companyName: form.companyName,
        factoryState: form.factoryState,
        factoryGstin: form.factoryGstin,
        factoryAddress: form.factoryAddress,
        companyPhone: form.companyPhone,
        companyEmail: form.companyEmail,
        invoiceFooter: form.invoiceFooter,
        varianceTolerancePct: Number(form.varianceTolerancePct),
      });
      setForm(res.settings);
      toast.success('Factory settings updated');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="card">Loading settings...</div>;

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink">Factory & Audit Settings</h1>
        <p className="text-sm text-muted">
          Controls GST state logic (CGST+SGST vs IGST) and production variance tolerance.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Company Name</label>
          <input
            value={form.companyName || ''}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
            className="w-full"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Factory State</label>
            <input
              value={form.factoryState || ''}
              onChange={(e) => setForm({ ...form, factoryState: e.target.value })}
              className="w-full"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Factory GSTIN</label>
            <input
              value={form.factoryGstin || ''}
              onChange={(e) => setForm({ ...form, factoryGstin: e.target.value })}
              className="w-full"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Factory Address</label>
          <input
            value={form.factoryAddress || ''}
            onChange={(e) => setForm({ ...form, factoryAddress: e.target.value })}
            className="w-full"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Business Phone</label>
            <input
              type="tel"
              value={form.companyPhone || ''}
              onChange={(e) => setForm({ ...form, companyPhone: e.target.value })}
              className="w-full"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Business Email</label>
            <input
              type="email"
              value={form.companyEmail || ''}
              onChange={(e) => setForm({ ...form, companyEmail: e.target.value })}
              className="w-full"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">Invoice Footer Note</label>
          <textarea
            rows={3}
            maxLength={500}
            value={form.invoiceFooter || ''}
            onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
            className="w-full"
            placeholder="Optional note printed at the bottom of invoices"
          />
          <p className="mt-1 text-xs text-muted">
            Printed on invoice PDFs. Up to 500 characters.
          </p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted">
            Variance Tolerance (%)
          </label>
          <input
            type="number"
            step="0.1"
            min="0"
            value={form.varianceTolerancePct ?? 3}
            onChange={(e) => setForm({ ...form, varianceTolerancePct: e.target.value })}
            className="w-40"
          />
          <p className="mt-1 text-xs text-muted">
            Default 3%. Material consumption or yield deviations beyond this threshold are flagged.
          </p>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
