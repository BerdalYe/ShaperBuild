// The device's own storage (IndexedDB) for the browser and Android versions:
// `files` are designs, `versions` their earlier saves, and `kept` holds the
// copy for "Recover unsaved work?".
const STORES = { files: 'path', versions: 'key', kept: 'key' };

const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(problem(req.error));
  });

function problem(err) {
  return new Error(err?.name === 'QuotaExceededError' ? 'There is no more room on this device' : err?.message || 'The file could not be written');
}

export async function database(name = 'shaperbuild') {
  let db;
  try {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(STORES)) req.result.createObjectStore(name, { keyPath });
      req.transaction.objectStore('files').createIndex('time', 'time');
    };
    db = await done(req);
  } catch (err) {
    console.warn('no storage on this device', err);
    return inMemory();
  }
  const store = (s, mode) => db.transaction(s, mode).objectStore(s);
  // A change is safe once its transaction is, not when the request is.
  const change = (s, fn) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(s, 'readwrite');
      tx.oncomplete = () => resolve(true);
      tx.onabort = tx.onerror = () => reject(problem(tx.error));
      fn(tx.objectStore(s));
    });
  return {
    get: (s, key) => done(store(s, 'readonly').get(key)),
    // Keys that start with `prefix`, in order.
    keys: (s, prefix) => done(store(s, 'readonly').getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`))),
    // [path, time] of every design, newest first, without reading the designs.
    times: () =>
      new Promise((resolve, reject) => {
        const out = [];
        const req = store('files', 'readonly').index('time').openKeyCursor(null, 'prev');
        req.onerror = () => reject(problem(req.error));
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(out);
          out.push([c.primaryKey, c.key]);
          c.continue();
        };
      }),
    put: (s, value) => change(s, (o) => o.put(value)),
    delete: (s, key) => change(s, (o) => o.delete(key)),
  };
}

// Some private windows have no storage: designs then last until the tab closes.
function inMemory() {
  const maps = Object.fromEntries(Object.keys(STORES).map((s) => [s, new Map()]));
  return {
    get: async (s, key) => maps[s].get(key),
    keys: async (s, prefix) => [...maps[s].keys()].filter((k) => k.startsWith(prefix)).sort(),
    times: async () => [...maps.files.values()].map((f) => [f.path, f.time]).sort((a, b) => b[1] - a[1]),
    put: async (s, value) => void maps[s].set(value[STORES[s]], value),
    delete: async (s, key) => void maps[s].delete(key),
  };
}
