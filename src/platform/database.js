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

function connect(name) {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    for (const [name, keyPath] of Object.entries(STORES)) req.result.createObjectStore(name, { keyPath });
    req.transaction.objectStore('files').createIndex('time', 'time');
  };
  return done(req);
}

export async function database(name = 'shaperbuild') {
  let db;
  try {
    db = await connect(name);
  } catch (err) {
    console.warn('no storage on this device', err);
    return inMemory();
  }
  // An iPhone or iPad can close the connection while the app is in the
  // background: then open it again.
  const begin = async (s, mode) => {
    try {
      return db.transaction(s, mode);
    } catch {
      db = await connect(name);
      return db.transaction(s, mode);
    }
  };
  // (Nothing may be awaited between a transaction and its first request.)
  const read = (s, fn) => begin(s, 'readonly').then((tx) => fn(tx.objectStore(s)));
  // A change is safe once its transaction is, not when the request is.
  const change = (s, fn) =>
    begin(s, 'readwrite').then(
      (tx) =>
        new Promise((resolve, reject) => {
          tx.oncomplete = () => resolve(true);
          tx.onabort = tx.onerror = () => reject(problem(tx.error));
          fn(tx.objectStore(s));
        }),
    );
  return {
    get: (s, key) => read(s, (o) => done(o.get(key))),
    // Keys that start with `prefix`, in order.
    keys: (s, prefix) => read(s, (o) => done(o.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)))),
    // [path, time] of every design, newest first, without reading the designs.
    times: () =>
      read('files', (o) => new Promise((resolve, reject) => {
        const out = [];
        const req = o.index('time').openKeyCursor(null, 'prev');
        req.onerror = () => reject(problem(req.error));
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(out);
          out.push([c.primaryKey, c.key]);
          c.continue();
        };
      })),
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
