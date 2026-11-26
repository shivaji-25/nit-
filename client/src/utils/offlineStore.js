import { openDB } from 'idb';
import { api } from '../api/client';

const DB_NAME = 'ota_offline_db';
const DB_VERSION = 1;

function getDb() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('catalog')) {
        db.createObjectStore('catalog');
      }
      if (!db.objectStoreNames.contains('orders_outbox')) {
        db.createObjectStore('orders_outbox', { keyPath: 'clientOrderId' });
      }
    },
  });
}

async function emitOutboxCount() {
  try {
    const outbox = await getOutboxOrders();
    window.dispatchEvent(
      new CustomEvent('ota-outbox-changed', { detail: { count: outbox.length } })
    );
  } catch {
    // ignore in non-browser/SSR
  }
}

export async function cacheSalesCatalog(data) {
  const db = await getDb();
  await db.put('catalog', data, 'sales_catalog');
}

export async function getCachedSalesCatalog() {
  const db = await getDb();
  return (await db.get('catalog', 'sales_catalog')) || null;
}

export async function queueOfflineOrder(orderDraft) {
  const db = await getDb();
  const record = {
    ...orderDraft,
    clientOrderId:
      orderDraft.clientOrderId ||
      `off_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    date: orderDraft.date || new Date().toISOString(),
    status: 'pending_sync',
  };
  await db.put('orders_outbox', record);
  await emitOutboxCount();
  return record;
}

export async function getOutboxOrders() {
  const db = await getDb();
  return db.getAll('orders_outbox');
}

export async function syncOutbox() {
  if (!navigator.onLine) return { synced: 0, remaining: (await getOutboxOrders()).length };
  const db = await getDb();
  const queued = await db.getAll('orders_outbox');
  let synced = 0;

  for (const item of queued) {
    try {
      await api.post('/orders', {
        clientOrderId: item.clientOrderId,
        customer: item.customer,
        date: item.date,
        lines: item.lines.map((l) => ({
          product: l.product,
          qty: l.qty,
          unit: l.unit || 'packet',
          pricePaise: l.pricePaise,
        })),
        notes: item.notes || '',
      });
      await db.delete('orders_outbox', item.clientOrderId);
      synced += 1;
    } catch {
      // keep in outbox for next retry
    }
  }

  await emitOutboxCount();
  return { synced, remaining: (await getOutboxOrders()).length };
}
