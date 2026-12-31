/**
 * Lightweight zero-dependency IndexedDB + BroadcastChannel offline-first outbox engine.
 * Queues mutations while offline and broadcasts instant cross-tab sync events.
 */

export interface OutboxEntry {
  id: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body: unknown;
  createdAt: string;
  retries: number;
}

const DB_NAME = 'hisaablite_v5_offline';
const DB_VERSION = 1;
const STORE_OUTBOX = 'outbox';
const STORE_CACHE = 'cache';
const CHANNEL_NAME = 'hisaablite_sync_bus';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function broadcastSync(type: string, payload?: unknown) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type, payload, at: Date.now() });
    ch.close();
  } catch {
    // ignore unsupported environments
  }
}

export function subscribeSync(handler: (msg: { type: string; payload?: unknown; at: number }) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(CHANNEL_NAME);
  ch.onmessage = (e) => handler(e.data);
  return () => ch.close();
}

export async function enqueueOutbox(entry: Omit<OutboxEntry, 'id' | 'createdAt' | 'retries'>): Promise<OutboxEntry> {
  const db = await openDb();
  const full: OutboxEntry = {
    ...entry,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    retries: 0,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).put(full);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  broadcastSync('OUTBOX_UPDATED', { id: full.id });
  return full;
}

export async function listOutbox(): Promise<OutboxEntry[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readonly');
    const req = tx.objectStore(STORE_OUTBOX).getAll();
    req.onsuccess = () => {
      const items = (req.result as OutboxEntry[]) || [];
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeOutbox(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OUTBOX, 'readwrite');
    tx.objectStore(STORE_OUTBOX).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  broadcastSync('OUTBOX_UPDATED', { id });
}

export async function flushOutbox(apiBase: string, token: string): Promise<{ synced: number; remaining: number }> {
  if (!navigator.onLine || !token) return { synced: 0, remaining: (await listOutbox()).length };
  const queue = await listOutbox();
  let synced = 0;
  for (const item of queue) {
    try {
      const res = await fetch(`${apiBase}${item.endpoint}`, {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(item.body),
      });
      if (res.ok) {
        await removeOutbox(item.id);
        synced++;
      }
    } catch {
      break; // network dropped again
    }
  }
  const remaining = (await listOutbox()).length;
  if (synced > 0) broadcastSync('SYNC_COMPLETE', { synced, remaining });
  return { synced, remaining };
}

export async function setOfflineCache<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    tx.objectStore(STORE_CACHE).put({ key, value, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineCache<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CACHE, 'readonly');
    const req = tx.objectStore(STORE_CACHE).get(key);
    req.onsuccess = () => resolve(req.result?.value ?? null);
    req.onerror = () => reject(req.error);
  });
}
