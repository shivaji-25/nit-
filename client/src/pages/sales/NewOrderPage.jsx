import React, { useEffect, useState, useMemo } from 'react';
import { Minus, Plus, Search, Check } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { formatPaise } from '../../utils/format';
import {
  cacheSalesCatalog,
  getCachedSalesCatalog,
  queueOfflineOrder,
  syncOutbox,
} from '../../utils/offlineStore';

export default function NewOrderPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [priceRules, setPriceRules] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [quantities, setQuantities] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        if (navigator.onLine) {
          const [cRes, pRes, prRes] = await Promise.all([
            api.get('/masters/customers'),
            api.get('/masters/products'),
            api.get('/masters/price-list'),
          ]);
          const payload = {
            customers: cRes.items || [],
            products: pRes.items || [],
            priceRules: prRes.items || [],
          };
          await cacheSalesCatalog(payload);
          setCustomers(payload.customers);
          setProducts(payload.products);
          setPriceRules(payload.priceRules);
          if (payload.customers.length === 1) {
            setSelectedCustomerId(payload.customers[0]._id);
          }
          return;
        }
      } catch {
        // fall through to cached catalog
      }

      const cached = await getCachedSalesCatalog();
      if (cached) {
        setCustomers(cached.customers || []);
        setProducts(cached.products || []);
        setPriceRules(cached.priceRules || []);
        if (cached.customers?.length === 1) {
          setSelectedCustomerId(cached.customers[0]._id);
        }
      } else {
        toast.error('Offline and no cached catalog yet. Connect once to sync.');
      }
    }
    load();

    const onOnline = () => {
      syncOutbox().then((res) => {
        if (res.synced > 0) {
          toast.success(`Synced ${res.synced} offline order(s)`);
        }
      });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [toast]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const getPricePaise = (product) => {
    if (selectedCustomerId) {
      const custRule = priceRules.find(
        (r) =>
          String(r.product?._id || r.product) === String(product._id) &&
          String(r.customer?._id || r.customer) === String(selectedCustomerId)
      );
      if (custRule) return custRule.pricePaise;
    }
    const defRule = priceRules.find(
      (r) =>
        String(r.product?._id || r.product) === String(product._id) &&
        !r.customer
    );
    return defRule ? defRule.pricePaise : product.sellingPricePaise;
  };

  const adjustQty = (productId, delta) => {
    setQuantities((prev) => {
      const next = Math.max(0, Number(prev[productId] || 0) + delta);
      return { ...prev, [productId]: next };
    });
  };

  const setExactQty = (productId, val) => {
    const num = Math.max(0, parseInt(val || '0', 10) || 0);
    setQuantities((prev) => ({ ...prev, [productId]: num }));
  };

  const orderLines = useMemo(() => {
    return products
      .filter((p) => Number(quantities[p._id] || 0) > 0)
      .map((p) => {
        const qty = Number(quantities[p._id]);
        const pricePaise = getPricePaise(p);
        return {
          product: p._id,
          productName: p.name,
          qty,
          unit: 'packet',
          qtyPackets: qty,
          pricePaise,
          lineTotalPaise: qty * pricePaise,
        };
      });
  }, [products, quantities, selectedCustomerId, priceRules]);

  const totalPaise = orderLines.reduce((s, l) => s + l.lineTotalPaise, 0);

  const handleSubmit = async () => {
    if (!selectedCustomerId) {
      toast.error('Please pick a customer first');
      return;
    }
    if (orderLines.length === 0) {
      toast.error('Add at least one product quantity');
      return;
    }

    const cust = customers.find((c) => c._id === selectedCustomerId);
    const clientOrderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      clientOrderId,
      customer: selectedCustomerId,
      lines: orderLines.map((l) => ({
        product: l.product,
        productName: l.productName,
        qty: l.qty,
        unit: 'packet',
        qtyPackets: l.qty,
        pricePaise: l.pricePaise,
        lineTotalPaise: l.lineTotalPaise,
      })),
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        await queueOfflineOrder({
          ...payload,
          customerName: cust?.name || 'Customer',
          totalPaise,
        });
        toast.info('Offline: Order saved locally with Pending sync');
        setQuantities({});
        return;
      }

      const res = await api.post('/orders', payload);
      toast.success(`Order ${res.order.orderNo} submitted`);
      setQuantities({});
    } catch (err) {
      if (!navigator.onLine || err.name === 'TypeError') {
        await queueOfflineOrder({
          ...payload,
          customerName: cust?.name || 'Customer',
          totalPaise,
        });
        toast.info('Weak network: Order queued for sync');
        setQuantities({});
      } else {
        toast.error(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="card space-y-3">
        <label className="block text-sm font-bold text-ink">1. Select Customer</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={customerSearch}
            onChange={(e) => setCustomerSearch(e.target.value)}
            placeholder="Search retailer or distributor..."
            className="w-full min-h-[48px] pl-9"
          />
        </div>
        <div className="grid gap-2">
          {filteredCustomers.map((c) => {
            const selected = c._id === selectedCustomerId;
            return (
              <button
                key={c._id}
                type="button"
                onClick={() => setSelectedCustomerId(c._id)}
                className={`flex min-h-[52px] items-center justify-between rounded-input border px-3 py-2 text-left transition ${
                  selected
                    ? 'border-primary bg-primary-light/70'
                    : 'border-gray-200 bg-white hover:bg-gray-50'
                }`}
              >
                <div>
                  <div className="font-semibold text-ink">{c.name}</div>
                  <div className="text-xs text-muted capitalize">
                    {c.customerType} &middot; {c.state}
                  </div>
                </div>
                {selected && <Check className="h-5 w-5 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card space-y-3">
        <div className="text-sm font-bold text-ink">2. Add Products (Packets)</div>
        <div className="space-y-3">
          {products.map((p) => {
            const qty = Number(quantities[p._id] || 0);
            const price = getPricePaise(p);
            return (
              <div
                key={p._id}
                className="flex flex-col gap-2 rounded-input border border-gray-200 p-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold text-ink">{p.name}</div>
                    <div className="text-xs text-muted">
                      {p.packSize} {p.unit} &middot; {formatPaise(price)} / pkt (+{p.gstRate}% GST)
                    </div>
                  </div>
                  {qty > 0 && (
                    <div className="text-sm font-bold text-primary">
                      {formatPaise(qty * price)}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustQty(p._id, -10)}
                      className="btn-secondary min-h-[48px] min-w-[48px] px-2 text-xs"
                    >
                      -10
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustQty(p._id, -1)}
                      className="btn-secondary min-h-[48px] min-w-[48px] px-0"
                      aria-label="Decrease"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={qty}
                    onChange={(e) => setExactQty(p._id, e.target.value)}
                    className="w-20 min-h-[48px] text-center text-base font-bold"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustQty(p._id, 1)}
                      className="btn-secondary min-h-[48px] min-w-[48px] px-0"
                      aria-label="Increase"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustQty(p._id, 10)}
                      className="btn-secondary min-h-[48px] min-w-[48px] px-2 text-xs"
                    >
                      +10
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sticky one-thumb submit bar */}
      <div className="fixed bottom-16 left-0 right-0 z-20 border-t border-gray-200 bg-white px-4 py-3 shadow-lg">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <div>
            <div className="text-xs text-muted">
              {orderLines.reduce((s, l) => s + l.qty, 0)} packets (pre-tax)
            </div>
            <div className="text-lg font-bold text-ink">{formatPaise(totalPaise)}</div>
          </div>
          <button
            type="button"
            disabled={submitting || orderLines.length === 0}
            onClick={handleSubmit}
            className="btn-primary min-h-[48px] px-6 text-base"
          >
            {submitting ? 'Saving...' : navigator.onLine ? 'Submit Order' : 'Save Offline'}
          </button>
        </div>
      </div>
    </div>
  );
}
