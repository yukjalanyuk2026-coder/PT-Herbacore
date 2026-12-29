import { PduDataset, PduId, UnitOverrideRule } from '../types/data';

const DB_NAME = 'herbacore_regional_pulse_v1';
const DB_VERSION = 1;
const STORE_DATASETS = 'datasets';
const STORE_RULES = 'unit_rules';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DATASETS)) {
        db.createObjectStore(STORE_DATASETS);
      }
      if (!db.objectStoreNames.contains(STORE_RULES)) {
        db.createObjectStore(STORE_RULES);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDatasetsToStorage(
  datasets: Record<PduId, PduDataset>
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      const store = tx.objectStore(STORE_DATASETS);
      store.put(datasets, 'all');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful silent skip if storage blocked
  }
}

export async function loadDatasetsFromStorage(): Promise<Record<PduId, PduDataset> | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DATASETS, 'readonly');
      const store = tx.objectStore(STORE_DATASETS);
      const req = store.get('all');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearDatasetsStorage(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DATASETS, 'readwrite');
      tx.objectStore(STORE_DATASETS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function saveUnitRules(rules: UnitOverrideRule[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readwrite');
      tx.objectStore(STORE_RULES).put(rules, 'rules');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadUnitRules(): Promise<UnitOverrideRule[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readonly');
      const req = tx.objectStore(STORE_RULES).get('rules');
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}
