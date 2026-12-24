/* ============================================================
   db.js — IndexedDB-обёртка для WordPoint
   Заменяет localStorage. Асинхронный API, большие объёмы.
   ============================================================ */
const DB_NAME = 'wordpoint';
const DB_VERSION = 1;
const STORE = 'files';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('date', 'date');
        store.createIndex('type', 'type');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror  = () => reject(req.error);
  });
  return dbPromise;
}

async function getStore(mode) {
  const db = await openDB();
  return db.transaction(STORE, mode).objectStore(STORE);
}

const reqToPromise = req => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror   = () => rej(req.error);
});

/* Публичный API — всё асинхронное */
window.DB = {
  async getAll() {
    const store = await getStore('readonly');
    return reqToPromise(store.getAll());
  },
  async get(id) {
    const store = await getStore('readonly');
    return reqToPromise(store.get(id));
  },
  async put(file) {
    const store = await getStore('readwrite');
    return reqToPromise(store.put(file));
  },
  async delete(id) {
    const store = await getStore('readwrite');
    return reqToPromise(store.delete(id));
  },
  async clear() {
    const store = await getStore('readwrite');
    return reqToPromise(store.clear());
  },
};

/* ------------------------------------------------------------
   Одноразовая миграция из localStorage (если там что-то лежит)
   Запускается один раз при первом открытии.
   ------------------------------------------------------------ */
window.DB.migrateFromLocalStorage = async function () {
  const OLD_KEY = 'wordpoint_files';
  if (localStorage.getItem('wordpoint_migrated')) return;

  try {
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || '[]');
    if (Array.isArray(old) && old.length) {
      for (const f of old) await window.DB.put(f);
    }
    localStorage.setItem('wordpoint_migrated', '1');
    // localStorage.removeItem(OLD_KEY); // раскомментируй, если хочешь почистить старое
  } catch (e) {
    console.warn('Миграция из localStorage не удалась:', e);
  }
};