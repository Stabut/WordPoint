/* ============================================================
   db.js — IndexedDB-обёртка для WordPoint
   База wordpoint (v2):
     - files    — презентации и другие файлы
     - accounts — аккаунты пользователей
   ============================================================ */
const DB_NAME = 'wordpoint';
const DB_VERSION = 2;
const STORE_FILES = 'files';
const STORE_ACCOUNTS = 'accounts';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = e => {
      const db = e.target.result;

      if (!db.objectStoreNames.contains(STORE_FILES)) {
        const store = db.createObjectStore(STORE_FILES, { keyPath: 'id' });
        store.createIndex('date', 'date');
        store.createIndex('type', 'type');
      }

      if (!db.objectStoreNames.contains(STORE_ACCOUNTS)) {
        db.createObjectStore(STORE_ACCOUNTS, { keyPath: 'username' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function getStore(storeName, mode) {
  const db = await openDB();
  return db.transaction(storeName, mode).objectStore(storeName);
}

const reqToPromise = req => new Promise((res, rej) => {
  req.onsuccess = () => res(req.result);
  req.onerror = () => rej(req.error);
});

/* Публичный API */
window.DB = {
  /* ---------- Файлы (презентации) ---------- */
  async getAll() {
    const store = await getStore(STORE_FILES, 'readonly');
    return reqToPromise(store.getAll());
  },
  async get(id) {
    const store = await getStore(STORE_FILES, 'readonly');
    return reqToPromise(store.get(id));
  },
  async put(file) {
    const store = await getStore(STORE_FILES, 'readwrite');
    return reqToPromise(store.put(file));
  },
  async delete(id) {
    const store = await getStore(STORE_FILES, 'readwrite');
    return reqToPromise(store.delete(id));
  },
  async clear() {
    const store = await getStore(STORE_FILES, 'readwrite');
    return reqToPromise(store.clear());
  },

  /* ---------- Аккаунты ---------- */
  async getAllAccounts() {
    const store = await getStore(STORE_ACCOUNTS, 'readonly');
    return reqToPromise(store.getAll());
  },
  async getAccount(username) {
    const store = await getStore(STORE_ACCOUNTS, 'readonly');
    return reqToPromise(store.get(username));
  },
  async putAccount(account) {
    const store = await getStore(STORE_ACCOUNTS, 'readwrite');
    return reqToPromise(store.put(account));
  },
  async deleteAccount(username) {
    const store = await getStore(STORE_ACCOUNTS, 'readwrite');
    return reqToPromise(store.delete(username));
  },
  async clearAccounts() {
    const store = await getStore(STORE_ACCOUNTS, 'readwrite');
    return reqToPromise(store.clear());
  },
};

/* ------------------------------------------------------------
   Миграция старых данных из localStorage:
   - wordpoint_files -> files
   - wp_accounts     -> accounts
   ------------------------------------------------------------ */
window.DB.migrateFromLocalStorage = async function () {
  /* Файлы */
  if (localStorage.getItem('wordpoint_migrated') !== '1') {
    try {
      const oldFiles = JSON.parse(localStorage.getItem('wordpoint_files') || '[]');
      if (Array.isArray(oldFiles) && oldFiles.length) {
        for (const f of oldFiles) {
          const existing = await window.DB.get(f.id);
          if (!existing) await window.DB.put(f);
        }
      }
      localStorage.setItem('wordpoint_migrated', '1');
    } catch (e) {
      console.warn('Миграция файлов из localStorage не удалась:', e);
    }
  }

  /* Аккаунты */
  if (localStorage.getItem('wp_accounts_migrated') !== '1') {
    try {
      const oldAccounts = JSON.parse(localStorage.getItem('wp_accounts') || '[]');
      if (Array.isArray(oldAccounts) && oldAccounts.length) {
        for (const acc of oldAccounts) {
          if (!acc || !acc.username) continue;
          const existing = await window.DB.getAccount(acc.username);
          if (!existing) await window.DB.putAccount(acc);
        }
      }
      localStorage.removeItem('wp_accounts');
      localStorage.setItem('wp_accounts_migrated', '1');
    } catch (e) {
      console.warn('Миграция аккаунтов из localStorage не удалась:', e);
    }
  }
};
