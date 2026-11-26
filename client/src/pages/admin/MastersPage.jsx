import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import DataTable from '../../components/ui/DataTable';
import { formatPaise, rupeesToPaise } from '../../utils/format';

const TABS = [
  { key: 'products', label: 'Products' },
  { key: 'customers', label: 'Customers' },
  { key: 'raw-materials', label: 'Raw Materials' },
  { key: 'packaging', label: 'Packaging' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'price-list', label: 'Price List' },
  { key: 'users', label: 'Team Users' },
];

export default function MastersPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState('products');
  const activeTabRef = useRef(tab);
  activeTabRef.current = tab;
  const loadRequestRef = useRef(0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');

  // Reference lists for dropdowns
  const [refs, setRefs] = useState({
    products: [],
    customers: [],
    packaging: [],
    salesmen: [],
  });

  const loadRefs = useCallback(async () => {
    try {
      const [p, c, pkg, u] = await Promise.all([
        api.get('/masters/products'),
        api.get('/masters/customers'),
        api.get('/masters/packaging'),
        api.get('/auth/users?role=salesman'),
      ]);
      setRefs({
        products: p.items || [],
        customers: c.items || [],
        packaging: pkg.items || [],
        salesmen: u.users || [],
      });
    } catch {
      // ignore initial ref errors
    }
  }, []);

  const loadTab = useCallback(async () => {
    const requestedTab = tab;
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    try {
      const data = await api.get(`/masters/${requestedTab}`);
      if (requestId === loadRequestRef.current && requestedTab === activeTabRef.current) {
        setItems(data.items || []);
      }
    } catch (err) {
      if (requestId === loadRequestRef.current && requestedTab === activeTabRef.current) {
        toast.error(err.message);
      }
    } finally {
      if (requestId === loadRequestRef.current && requestedTab === activeTabRef.current) {
        setLoading(false);
      }
    }
  }, [tab, toast]);

  useEffect(() => {
    loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    setShowForm(false);
    setEditing(null);
    loadTab();
    return () => {
      loadRequestRef.current += 1;
    };
  }, [tab, loadTab]);

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    if (tab === 'products') {
      setForm({
        name: '',
        sku: '',
        packSize: 200,
        unit: 'g',
        hsn: '21069099',
        gstRate: 5,
        sellingPriceRupees: '50',
        pouchItem: '',
        cartonItem: '',
        packetsPerCarton: 20,
      });
    } else if (tab === 'customers') {
      setForm({
        name: '',
        customerType: 'retailer',
        gstin: '',
        state: 'Tamil Nadu',
        address: '',
        phone: '',
        assignedSalesman: '',
      });
    } else if (tab === 'raw-materials') {
      setForm({ name: '', baseUnit: 'kg', reorderLevel: 10 });
    } else if (tab === 'packaging') {
      setForm({ name: '', baseUnit: 'piece', reorderLevel: 100 });
    } else if (tab === 'suppliers') {
      setForm({ name: '', gstin: '', state: 'Tamil Nadu', phone: '', address: '' });
    } else if (tab === 'price-list') {
      setForm({ product: '', customer: '', priceRupees: '' });
    } else if (tab === 'users') {
      setForm({ name: '', email: '', role: 'salesman', phone: '', password: '' });
    }
    setShowForm(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setFormError('');
    if (tab === 'products') {
      setForm({
        name: row.name,
        sku: row.sku || '',
        packSize: row.packSize,
        unit: row.unit,
        hsn: row.hsn,
        gstRate: row.gstRate,
        sellingPriceRupees: String((row.sellingPricePaise || 0) / 100),
        pouchItem: row.pouchItem?._id || row.pouchItem || '',
        cartonItem: row.cartonItem?._id || row.cartonItem || '',
        packetsPerCarton: row.packetsPerCarton || 20,
      });
    } else if (tab === 'customers') {
      setForm({
        name: row.name,
        customerType: row.customerType,
        gstin: row.gstin || '',
        state: row.state,
        address: row.address || '',
        phone: row.phone || '',
        assignedSalesman: row.assignedSalesman?._id || row.assignedSalesman || '',
      });
    } else if (tab === 'raw-materials' || tab === 'packaging') {
      setForm({ name: row.name, baseUnit: row.baseUnit, reorderLevel: row.reorderLevel || 0 });
    } else if (tab === 'suppliers') {
      setForm({
        name: row.name,
        gstin: row.gstin || '',
        state: row.state || 'Tamil Nadu',
        phone: row.phone || '',
        address: row.address || '',
      });
    } else if (tab === 'users') {
      setForm({
        name: row.name,
        email: row.email,
        role: row.role,
        phone: row.phone || '',
        password: '',
      });
    }
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      let payload = { ...form };
      if (tab === 'users') {
        if (!form.name?.trim() || !form.email?.trim() || !form.role) {
          throw new Error('Name, email, and role are required');
        }
        if (!editing && !form.password) throw new Error('Password is required');
        if (form.password && form.password.length < 8) {
          throw new Error('Password must be at least 8 characters');
        }
        payload = {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          phone: form.phone?.trim() || '',
          ...(form.password ? { password: form.password } : {}),
        };
      } else if (tab === 'products') {
        if (!form.name?.trim()) throw new Error('Product name is required');
        payload = {
          name: form.name.trim(),
          sku: form.sku?.trim() || '',
          packSize: Number(form.packSize),
          unit: form.unit,
          hsn: form.hsn?.trim(),
          gstRate: Number(form.gstRate),
          sellingPricePaise: rupeesToPaise(form.sellingPriceRupees),
          pouchItem: form.pouchItem || null,
          cartonItem: form.cartonItem || null,
          packetsPerCarton: Number(form.packetsPerCarton) || 20,
        };
      } else if (tab === 'customers') {
        if (!form.name?.trim() || !form.state?.trim()) {
          throw new Error('Customer name and state are required');
        }
        payload.assignedSalesman = form.assignedSalesman || null;
      } else if (tab === 'raw-materials' || tab === 'packaging') {
        if (!form.name?.trim()) throw new Error('Name is required');
        payload.reorderLevel = Number(form.reorderLevel) || 0;
      } else if (tab === 'suppliers') {
        if (!form.name?.trim()) throw new Error('Supplier name is required');
      } else if (tab === 'price-list') {
        if (!form.product) throw new Error('Product is required');
        payload = {
          product: form.product,
          customer: form.customer || null,
          pricePaise: rupeesToPaise(form.priceRupees),
        };
      }

      if (editing && tab !== 'price-list') {
        await api.put(`/masters/${tab}/${editing._id}`, payload);
        toast.success('Updated record');
      } else {
        await api.post(`/masters/${tab}`, payload);
        toast.success('Saved record');
      }
      setShowForm(false);
      await loadTab();
      await loadRefs();
    } catch (err) {
      setFormError(err.message);
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    try {
      await api.delete(`/masters/${tab}/${row._id}`);
      toast.success(tab === 'price-list' ? 'Deleted price rule' : 'Deactivated record');
      loadTab();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleToggleUserActive = async (row) => {
    if (row.active && row._id === user?._id) {
      toast.error('You cannot deactivate your own account');
      return;
    }
    try {
      if (row.active) {
        await api.delete(`/masters/users/${row._id}`);
      } else {
        await api.put(`/masters/users/${row._id}`, { active: true });
      }
      toast.success(row.active ? 'User deactivated' : 'User reactivated');
      await loadTab();
      await loadRefs();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const columnsByTab = {
    products: [
      { key: 'name', header: 'Product', accessor: 'name', sortable: true },
      {
        key: 'pack',
        header: 'Pack Size',
        render: (r) => `${r.packSize} ${r.unit}`,
      },
      { key: 'hsn', header: 'HSN', accessor: 'hsn' },
      { key: 'gst', header: 'GST %', render: (r) => `${r.gstRate}%` },
      {
        key: 'price',
        header: 'Selling Price',
        sortable: true,
        sortValue: (r) => r.sellingPricePaise,
        render: (r) => formatPaise(r.sellingPricePaise),
      },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ),
      },
    ],
    customers: [
      { key: 'name', header: 'Name', accessor: 'name', sortable: true },
      { key: 'type', header: 'Type', accessor: 'customerType', sortable: true },
      { key: 'state', header: 'State', accessor: 'state', sortable: true },
      { key: 'gstin', header: 'GSTIN', accessor: 'gstin' },
      {
        key: 'salesman',
        header: 'Salesman',
        render: (r) => r.assignedSalesman?.name || '-',
      },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ),
      },
    ],
    'raw-materials': [
      { key: 'name', header: 'Material', accessor: 'name', sortable: true },
      { key: 'unit', header: 'Base Unit', accessor: 'baseUnit' },
      { key: 'reorder', header: 'Reorder Level', render: (r) => `${r.reorderLevel} ${r.baseUnit}` },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ),
      },
    ],
    packaging: [
      { key: 'name', header: 'Item', accessor: 'name', sortable: true },
      { key: 'unit', header: 'Base Unit', accessor: 'baseUnit' },
      { key: 'reorder', header: 'Reorder Level', render: (r) => `${r.reorderLevel} ${r.baseUnit}` },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ),
      },
    ],
    suppliers: [
      { key: 'name', header: 'Supplier', accessor: 'name', sortable: true },
      { key: 'state', header: 'State', accessor: 'state' },
      { key: 'gstin', header: 'GSTIN', accessor: 'gstin' },
      { key: 'phone', header: 'Phone', accessor: 'phone' },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => openEdit(r)}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
        ),
      },
    ],
    'price-list': [
      {
        key: 'product',
        header: 'Product',
        searchValue: (r) => r.product?.name,
        render: (r) => r.product?.name || '-',
      },
      {
        key: 'customer',
        header: 'Customer Scope',
        searchValue: (r) => r.customer?.name || 'Default',
        render: (r) => r.customer?.name || 'Default (All Customers)',
      },
      {
        key: 'price',
        header: 'Override Price',
        render: (r) => formatPaise(r.pricePaise),
      },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <button
            type="button"
            onClick={() => handleDelete(r)}
            className="btn-secondary px-2.5 py-1 text-xs text-status-flag"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
        ),
      },
    ],
    users: [
      { key: 'name', header: 'Name', accessor: 'name', sortable: true },
      { key: 'email', header: 'Email', accessor: 'email', sortable: true },
      {
        key: 'role',
        header: 'Role',
        render: (r) =>
          typeof r.role === 'string' && r.role
            ? r.role.charAt(0).toUpperCase() + r.role.slice(1)
            : 'Unassigned',
      },
      { key: 'phone', header: 'Phone', accessor: 'phone' },
      {
        key: 'status',
        header: 'Status',
        render: (r) => (r.active ? 'Active' : 'Inactive'),
      },
      {
        key: 'actions',
        header: 'Actions',
        render: (r) => (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => openEdit(r)}
              className="btn-secondary px-2.5 py-1 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button
              type="button"
              onClick={() => handleToggleUserActive(r)}
              disabled={r.active && r._id === user?._id}
              className="btn-secondary px-2.5 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            >
              {r.active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        ),
      },
    ],
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Master Data</h1>
          <p className="text-sm text-muted">
            Products, customers, materials, suppliers, pricing, and team accounts.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="btn-primary">
          <Plus className="h-4 w-4" /> Add {TABS.find((t) => t.key === tab)?.label}
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-input px-3.5 py-2 text-sm font-medium transition ${
              tab === t.key
                ? 'bg-primary text-white'
                : 'bg-white text-muted hover:text-ink border border-gray-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="card space-y-4 border-primary/20">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">
              {editing ? 'Edit Record' : `New ${TABS.find((t) => t.key === tab)?.label}`}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm text-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>

          {tab === 'products' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">SKU</label>
                <input
                  value={form.sku || ''}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Pack Size *</label>
                <input
                  type="number"
                  step="any"
                  value={form.packSize || ''}
                  onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Unit *</label>
                <select
                  value={form.unit || 'g'}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full"
                >
                  <option value="g">g</option>
                  <option value="kg">kg</option>
                  <option value="ml">ml</option>
                  <option value="litre">litre</option>
                  <option value="piece">piece</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">HSN *</label>
                <input
                  value={form.hsn || ''}
                  onChange={(e) => setForm({ ...form, hsn: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">GST % *</label>
                <input
                  type="number"
                  step="any"
                  value={form.gstRate ?? 5}
                  onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Selling Price (Rs) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.sellingPriceRupees || ''}
                  onChange={(e) => setForm({ ...form, sellingPriceRupees: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Pouch Packaging</label>
                <select
                  value={form.pouchItem || ''}
                  onChange={(e) => setForm({ ...form, pouchItem: e.target.value })}
                  className="w-full"
                >
                  <option value="">-- Select Pouch --</option>
                  {refs.packaging.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Carton Packaging</label>
                <select
                  value={form.cartonItem || ''}
                  onChange={(e) => setForm({ ...form, cartonItem: e.target.value })}
                  className="w-full"
                >
                  <option value="">-- Select Carton --</option>
                  {refs.packaging.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Packets / Carton</label>
                <input
                  type="number"
                  value={form.packetsPerCarton || 20}
                  onChange={(e) => setForm({ ...form, packetsPerCarton: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {tab === 'customers' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Type *</label>
                <select
                  value={form.customerType || 'retailer'}
                  onChange={(e) => setForm({ ...form, customerType: e.target.value })}
                  className="w-full"
                >
                  <option value="retailer">Retailer</option>
                  <option value="distributor">Distributor</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">State *</label>
                <input
                  value={form.state || ''}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">GSTIN</label>
                <input
                  value={form.gstin || ''}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Assigned Salesman</label>
                <select
                  value={form.assignedSalesman || ''}
                  onChange={(e) => setForm({ ...form, assignedSalesman: e.target.value })}
                  className="w-full"
                >
                  <option value="">-- Unassigned --</option>
                  {refs.salesmen.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
                <input
                  type="tel"
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Address</label>
                <input
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {(tab === 'raw-materials' || tab === 'packaging') && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Base Unit *</label>
                <select
                  value={form.baseUnit || (tab === 'packaging' ? 'piece' : 'kg')}
                  onChange={(e) => setForm({ ...form, baseUnit: e.target.value })}
                  className="w-full"
                >
                  {tab === 'raw-materials' ? (
                    <>
                      <option value="kg">kg</option>
                      <option value="g">g</option>
                      <option value="litre">litre</option>
                      <option value="ml">ml</option>
                      <option value="piece">piece</option>
                    </>
                  ) : (
                    <>
                      <option value="piece">piece</option>
                      <option value="packet">packet</option>
                      <option value="carton">carton</option>
                    </>
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Reorder Level</label>
                <input
                  type="number"
                  step="any"
                  value={form.reorderLevel ?? 0}
                  onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {tab === 'suppliers' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">State</label>
                <input
                  value={form.state || ''}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">GSTIN</label>
                <input
                  value={form.gstin || ''}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
                <input
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted">Address</label>
                <input
                  value={form.address || ''}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {tab === 'price-list' && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Product *</label>
                <select
                  value={form.product || ''}
                  onChange={(e) => setForm({ ...form, product: e.target.value })}
                  className="w-full"
                >
                  <option value="">-- Select Product --</option>
                  {refs.products.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Customer (leave blank for Default)
                </label>
                <select
                  value={form.customer || ''}
                  onChange={(e) => setForm({ ...form, customer: e.target.value })}
                  className="w-full"
                >
                  <option value="">Default (All Customers)</option>
                  {refs.customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.state})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Price (Rs) *</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.priceRupees || ''}
                  onChange={(e) => setForm({ ...form, priceRupees: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Name *</label>
                <input
                  value={form.name || ''}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Email *</label>
                <input
                  type="email"
                  value={form.email || ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Role *</label>
                <select
                  value={form.role || 'salesman'}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="w-full"
                >
                  <option value="salesman">Salesman</option>
                  <option value="production">Production</option>
                  <option value="accountant">Accountant</option>
                  <option value="admin">Admin</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Phone</label>
                <input
                  type="tel"
                  value={form.phone || ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">
                  Password {editing ? '(leave blank to keep current)' : '*'}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required={!editing}
                  value={form.password || ''}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
          )}

          {formError && (
            <div className="rounded-input border border-red-200 bg-red-50 px-3 py-2 text-xs text-status-flag">
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      <div className="card">
        <DataTable
          columns={columnsByTab[tab]}
          data={items}
          loading={loading}
          searchPlaceholder={`Search ${tab.replace('-', ' ')}...`}
        />
      </div>
    </div>
  );
}
