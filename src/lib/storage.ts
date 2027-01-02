import {
  BackupEnvelope,
  MasterOutletStore,
  MasterProductUnitStore,
  PduDataset,
  PduId,
  ProductAliasRule,
  UnitOverrideRule,
  UploadedFileRecord,
} from '../types/data';

const DB_NAME = 'herbacore_regional_pulse_v1';
const DB_VERSION = 2;
const STORE_DATASETS = 'datasets';
const STORE_RULES = 'unit_rules';
const STORE_UPLOAD_HISTORY = 'upload_history';
const STORE_UPLOAD_BLOBS = 'upload_blobs';
const PDU_IDS: PduId[] = ['bina-mitra', 'binaya', 'bouty', 'parama', 'djs'];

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
      if (!db.objectStoreNames.contains(STORE_UPLOAD_HISTORY)) {
        db.createObjectStore(STORE_UPLOAD_HISTORY);
      }
      if (!db.objectStoreNames.contains(STORE_UPLOAD_BLOBS)) {
        db.createObjectStore(STORE_UPLOAD_BLOBS);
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

export async function saveProductAliases(aliases: ProductAliasRule[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readwrite');
      tx.objectStore(STORE_RULES).put(aliases, 'product_aliases');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadProductAliases(): Promise<ProductAliasRule[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readonly');
      const req = tx.objectStore(STORE_RULES).get('product_aliases');
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveMasterOutlets(store: MasterOutletStore | null): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readwrite');
      if (store) {
        tx.objectStore(STORE_RULES).put(store, 'master_outlets');
      } else {
        tx.objectStore(STORE_RULES).delete('master_outlets');
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadMasterOutlets(): Promise<MasterOutletStore | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readonly');
      const req = tx.objectStore(STORE_RULES).get('master_outlets');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveMasterProductUnits(store: MasterProductUnitStore | null): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readwrite');
      if (store) {
        tx.objectStore(STORE_RULES).put(store, 'master_product_units');
      } else {
        tx.objectStore(STORE_RULES).delete('master_product_units');
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadMasterProductUnits(): Promise<MasterProductUnitStore | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RULES, 'readonly');
      const req = tx.objectStore(STORE_RULES).get('master_product_units');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function exportBackupJson(
  datasets: Record<PduId, PduDataset>,
  unitRules: UnitOverrideRule[],
  productAliases: ProductAliasRule[],
  masterOutlets?: MasterOutletStore | null,
  masterProductUnits?: MasterProductUnitStore | null
): void {
  const envelope: BackupEnvelope = {
    app: 'herbacore-regional-pulse',
    version: 1,
    exportedAt: new Date().toISOString(),
    datasets,
    unitRules,
    productAliases,
    masterOutlets: masterOutlets || null,
    masterProductUnits: masterProductUnits || null,
  };
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Herbacore_Backup_5PDU_${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseBackupJsonFile(file: File): Promise<BackupEnvelope> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<BackupEnvelope>;
  if (!parsed || typeof parsed !== 'object' || !parsed.datasets) {
    throw new Error('Format file backup tidak valid.');
  }
  const hasAllPdu = PDU_IDS.every(
    (id) => parsed.datasets && typeof parsed.datasets[id] === 'object' && parsed.datasets[id] !== null
  );
  if (!hasAllPdu) {
    throw new Error('File backup tidak lengkap (data 5 PDU tidak ditemukan).');
  }
  return {
    app: 'herbacore-regional-pulse',
    version: 1,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    datasets: parsed.datasets as Record<PduId, PduDataset>,
    unitRules: Array.isArray(parsed.unitRules) ? parsed.unitRules : [],
    productAliases: Array.isArray(parsed.productAliases) ? parsed.productAliases : [],
    masterOutlets: parsed.masterOutlets || null,
    masterProductUnits: parsed.masterProductUnits || null,
  };
}

export async function loadUploadHistory(): Promise<UploadedFileRecord[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_UPLOAD_HISTORY, 'readonly');
      const req = tx.objectStore(STORE_UPLOAD_HISTORY).get('list');
      req.onsuccess = () => {
        const list = (req.result || []) as UploadedFileRecord[];
        resolve(
          [...list].sort(
            (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
          )
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveUploadedFileArchive(
  record: UploadedFileRecord,
  file?: File
): Promise<UploadedFileRecord[]> {
  let blobSaved = false;
  if (file) {
    try {
      const buffer = await file.arrayBuffer();
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_UPLOAD_BLOBS, 'readwrite');
        tx.objectStore(STORE_UPLOAD_BLOBS).put(
          {
            buffer,
            type:
              file.type ||
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            fileName: file.name,
          },
          record.id
        );
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      blobSaved = true;
    } catch {
      blobSaved = false;
    }
  }

  const finalRecord: UploadedFileRecord = { ...record, hasFileBlob: blobSaved };
  const existing = await loadUploadHistory();
  const next = [finalRecord, ...existing.filter((r) => r.id !== finalRecord.id)].slice(0, 60);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_UPLOAD_HISTORY, 'readwrite');
      tx.objectStore(STORE_UPLOAD_HISTORY).put(next, 'list');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors gracefully
  }
  return next;
}

export async function downloadArchivedExcelFile(record: UploadedFileRecord): Promise<boolean> {
  try {
    const db = await openDb();
    const stored = await new Promise<{ buffer: ArrayBuffer; type: string; fileName: string } | null>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_UPLOAD_BLOBS, 'readonly');
        const req = tx.objectStore(STORE_UPLOAD_BLOBS).get(record.id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      }
    );
    if (!stored || !stored.buffer) return false;
    const blob = new Blob([stored.buffer], {
      type:
        stored.type ||
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = stored.fileName || record.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function deleteArchivedExcelFile(id: string): Promise<UploadedFileRecord[]> {
  const existing = await loadUploadHistory();
  const next = existing.filter((r) => r.id !== id);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_UPLOAD_HISTORY, STORE_UPLOAD_BLOBS], 'readwrite');
      tx.objectStore(STORE_UPLOAD_HISTORY).put(next, 'list');
      tx.objectStore(STORE_UPLOAD_BLOBS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
  return next;
}

export async function clearArchivedExcelFiles(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_UPLOAD_HISTORY, STORE_UPLOAD_BLOBS], 'readwrite');
      tx.objectStore(STORE_UPLOAD_HISTORY).clear();
      tx.objectStore(STORE_UPLOAD_BLOBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}


