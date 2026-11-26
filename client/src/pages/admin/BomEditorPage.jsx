import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Link2 } from 'lucide-react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function getUnitsForBaseUnit(baseUnit) {
  if (baseUnit === 'kg' || baseUnit === 'g') return ['kg', 'g'];
  if (baseUnit === 'litre' || baseUnit === 'ml') return ['litre', 'ml'];
  if (baseUnit === 'packet' || baseUnit === 'carton') return ['packet', 'carton'];
  if (baseUnit === 'piece') return ['piece'];
  return [];
}

function getCatalogItem(itemType, itemId, rawMaterials, packaging) {
  const catalog = itemType === 'packaging' ? packaging : rawMaterials;
  return catalog.find((item) => item._id === itemId);
}

export default function BomEditorPage() {
  const toast = useToast();
  const [boms, setBoms] = useState([]);
  const [products, setProducts] = useState([]);
  const [rawMaterials, setRawMaterials] = useState([]);
  const [packaging, setPackaging] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState('');
  const [batchOutputWeight, setBatchOutputWeight] = useState(40);
  const [batchOutputUnit, setBatchOutputUnit] = useState('kg');
  const [batchOutputPackets, setBatchOutputPackets] = useState('');
  const [lines, setLines] = useState([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes, rRes, pkgRes] = await Promise.all([
        api.get('/boms'),
        api.get('/masters/products'),
        api.get('/masters/raw-materials'),
        api.get('/masters/packaging'),
      ]);
      const raws = rRes.items || [];
      setBoms(bRes.boms || []);
      setProducts(pRes.items || []);
      setRawMaterials(raws);
      setPackaging(pkgRes.items || []);
      setLines((prev) => {
        if ((prev.length === 0 || (prev.length === 1 && !prev[0].item)) && raws.length > 0) {
          return [
            {
              itemType: 'raw',
              item: raws[0]._id,
              qtyPerBatch: prev[0]?.qtyPerBatch || '',
              unit: raws[0].baseUnit || 'kg',
            },
          ];
        }
        return prev;
      });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const startNew = () => {
    setEditingId(null);
    setName('');
    setBatchOutputWeight(40);
    setBatchOutputUnit('kg');
    setBatchOutputPackets('');
    const firstRaw = rawMaterials[0];
    setLines([
      {
        itemType: 'raw',
        item: firstRaw?._id || '',
        qtyPerBatch: '',
        unit: firstRaw?.baseUnit || 'kg',
      },
    ]);
  };

  const startEdit = (b) => {
    setEditingId(b._id);
    setName(b.name);
    setBatchOutputWeight(b.batchOutputWeight);
    setBatchOutputUnit(b.batchOutputUnit || 'kg');
    setBatchOutputPackets(b.batchOutputPackets ?? '');
    setLines((b.lines || []).map((line) => {
      const itemId = line.item?._id || line.item;
      const item = getCatalogItem(line.itemType, itemId, rawMaterials, packaging);
      const units = getUnitsForBaseUnit(item?.baseUnit);
      return {
        itemType: line.itemType,
        item: itemId,
        qtyPerBatch: line.qtyPerBatch,
        unit: units.includes(line.unit) ? line.unit : item?.baseUnit || line.unit,
      };
    }));
  };

  const addLine = () => {
    const firstRaw = rawMaterials[0];
    setLines([
      ...lines,
      {
        itemType: 'raw',
        item: firstRaw?._id || '',
        qtyPerBatch: '',
        unit: firstRaw?.baseUnit || 'kg',
      },
    ]);
  };

  const updateLine = (idx, patch) => {
    setLines(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const removeLine = (idx) => {
    setLines(lines.filter((_, i) => i !== idx));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Please enter a BOM / recipe name');
      return;
    }
    if (!Number.isFinite(Number(batchOutputWeight)) || !(Number(batchOutputWeight) > 0)) {
      toast.error('Please enter a valid batch output weight (> 0)');
      return;
    }
    if (
      batchOutputPackets !== '' &&
      (!Number.isFinite(Number(batchOutputPackets)) || !(Number(batchOutputPackets) > 0))
    ) {
      toast.error('Please enter a valid fallback packet count (> 0)');
      return;
    }
    if (lines.length === 0) {
      toast.error('Please add at least one ingredient line');
      return;
    }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.item) {
        toast.error(`Line #${i + 1}: Please select an ingredient item`);
        return;
      }
      if (!Number.isFinite(Number(l.qtyPerBatch)) || !(Number(l.qtyPerBatch) > 0)) {
        toast.error(`Line #${i + 1}: Please enter a valid quantity greater than zero`);
        return;
      }
      const item = getCatalogItem(l.itemType, l.item, rawMaterials, packaging);
      if (!item || !getUnitsForBaseUnit(item.baseUnit).includes(l.unit)) {
        toast.error(`Line #${i + 1}: Select an item and a compatible unit`);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        batchOutputWeight: Number(batchOutputWeight),
        batchOutputUnit,
        batchOutputPackets: batchOutputPackets === '' ? null : Number(batchOutputPackets),
        lines: lines.map((l) => ({
          item: l.item,
          itemType: l.itemType,
          qtyPerBatch: Number(l.qtyPerBatch),
          unit: l.unit,
        })),
      };
      if (editingId) {
        await api.put(`/boms/${editingId}`, payload);
        toast.success('BOM updated');
      } else {
        await api.post('/boms', payload);
        toast.success('BOM created');
      }
      startNew();
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const assignBomToProduct = async (productId, bomId) => {
    try {
      await api.put(`/masters/products/${productId}`, { bom: bomId || null });
      toast.success('Product linked to BOM');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (bomId) => {
    if (!window.confirm('Are you sure you want to delete this recipe? Linked products will be unlinked.')) return;
    try {
      await api.delete(`/boms/${bomId}`);
      toast.success('BOM recipe deleted');
      if (editingId === bomId) startNew();
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">BOM Editor (Pack-Size Independent)</h1>
          <p className="text-sm text-muted">
            Define recipes by bulk batch output weight so 200 g, 500 g, or 1 kg products can share one BOM.
          </p>
        </div>
        <button type="button" onClick={startNew} className="btn-secondary">
          <Plus className="h-4 w-4" /> New BOM
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleSave} className="card space-y-4">
          <h2 className="text-base font-bold text-ink">
            {editingId ? 'Edit Recipe BOM' : 'Create Recipe BOM'}
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-muted">Recipe / BOM Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Murukku Base Batch"
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Batch Output Weight *</label>
              <input
                type="number"
                step="any"
                min="0.001"
                required
                value={batchOutputWeight}
                onChange={(e) => setBatchOutputWeight(e.target.value)}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Output Unit</label>
              <select
                value={batchOutputUnit}
                onChange={(e) => setBatchOutputUnit(e.target.value)}
                className="w-full"
              >
                <option value="kg">kg</option>
                <option value="g">g</option>
                <option value="litre">litre</option>
                <option value="ml">ml</option>
                <option value="piece">piece</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-muted">
                Fallback Batch Output (packets, optional)
              </label>
              <input
                type="number"
                step="any"
                min="0.001"
                value={batchOutputPackets}
                onChange={(e) => setBatchOutputPackets(e.target.value)}
                placeholder="Used when output unit cannot be converted to the product unit"
                className="w-full"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                Ingredient Lines (Per Batch)
              </span>
              <button type="button" onClick={addLine} className="btn-secondary px-2.5 py-1 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Line
              </button>
            </div>
            {lines.map((line, idx) => {
              const catalog = line.itemType === 'packaging' ? packaging : rawMaterials;
              const pickedItem = catalog.find((item) => item._id === line.item);
              const unitOptions = getUnitsForBaseUnit(pickedItem?.baseUnit);
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.itemType}
                    onChange={(e) => {
                      const itemType = e.target.value;
                      const nextCatalog = itemType === 'packaging' ? packaging : rawMaterials;
                      const firstItem = nextCatalog[0];
                      updateLine(idx, {
                        itemType,
                        item: firstItem?._id || '',
                        unit: firstItem?.baseUnit || '',
                      });
                    }}
                    className="col-span-3 text-xs"
                  >
                    <option value="raw">Raw</option>
                    <option value="packaging">Pack</option>
                  </select>
                  <select
                    value={line.item}
                    onChange={(e) => {
                      const picked = catalog.find((c) => c._id === e.target.value);
                      updateLine(idx, {
                        item: e.target.value,
                        unit: picked?.baseUnit || line.unit,
                      });
                    }}
                    className="col-span-4 text-xs"
                  >
                    <option value="">-- Item --</option>
                    {catalog.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    required
                    placeholder="Qty"
                    value={line.qtyPerBatch}
                    onChange={(e) => updateLine(idx, { qtyPerBatch: e.target.value })}
                    className="col-span-2 text-xs"
                  />
                  <select
                    value={line.unit}
                    onChange={(e) => updateLine(idx, { unit: e.target.value })}
                    className="col-span-2 text-xs"
                    disabled={unitOptions.length === 0}
                  >
                    {unitOptions.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    className="col-span-1 text-status-flag hover:opacity-75"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editingId ? 'Update BOM' : 'Create BOM'}
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <div className="card space-y-3">
            <h2 className="text-base font-bold text-ink">Saved BOM Recipes</h2>
            {loading ? (
              <div className="text-sm text-muted">Loading BOMs...</div>
            ) : boms.length === 0 ? (
              <div className="text-sm text-muted">No BOMs created yet.</div>
            ) : (
              boms.map((b) => (
                <div
                  key={b._id}
                  className="rounded-input border border-gray-200 p-3 hover:border-primary/40"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-ink">{b.name}</div>
                      <div className="text-xs text-muted">
                        1 batch = {b.batchOutputWeight} {b.batchOutputUnit}
                      </div>
                      {b.batchOutputPackets ? (
                        <div className="text-xs text-muted">
                          Fallback output: {b.batchOutputPackets} packets
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(b)}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(b._id)}
                        className="rounded-input p-1.5 text-muted hover:bg-gray-100 hover:text-status-flag"
                        title="Delete BOM"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-gray-700">
                    {(b.lines || []).map((l, i) => (
                      <li key={i} className="flex justify-between">
                        <span>{l.item?.name || 'Item'}</span>
                        <span className="font-medium">
                          {l.qtyPerBatch} {l.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>

          <div className="card space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4 text-primary" />
              <h2 className="text-base font-bold text-ink">Link Products to Shared BOM</h2>
            </div>
            <div className="space-y-2">
              {products.map((p) => (
                <div key={p._id} className="flex items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-medium text-ink">{p.name}</div>
                    <div className="text-xs text-muted">
                      Pack: {p.packSize} {p.unit}
                    </div>
                  </div>
                  <select
                    value={p.bom?._id || p.bom || ''}
                    onChange={(e) => assignBomToProduct(p._id, e.target.value)}
                    className="w-48 text-xs"
                  >
                    <option value="">-- Unlinked --</option>
                    {boms.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
