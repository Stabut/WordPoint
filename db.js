/* ============================================================
   db.js — хранилище WordPoint
   IndexedDB -> localStorage -> память (in-memory)
   ============================================================ */

(function () {
  const DB_NAME = 'wordpoint';
  const DB_VERSION = 1;
  const STORE = 'files';
  const LS_KEY = 'wordpoint_files_fallback';

  let dbPromise = null;
  let mode = 'indexeddb'; // 'indexeddb' | 'localstorage' | 'memory'
  const memoryStore = new Map();

  function detectIndexedDB() {
    try {
      if (!window.indexedDB) return false;
      // В некоторых браузерах обращение к open в приватном режиме/песочнице падает
      return true;
    } catch (e) {
      return false;
    }
  }

  function switchToFallback(reason) {
    if (mode !== 'indexeddb') return;
    mode = 'localstorage';
    try {
      // Проверяем, можно ли писать в localStorage
      localStorage.setItem('__wp_test__', '1');
      localStorage.removeItem('__wp_test__');
    } catch (e) {
      mode = 'memory';
    }
    console.warn('[WordPoint DB] Переключение на fallback:', mode, reason || '');
    window.dispatchEvent(new CustomEvent('db-fallback', {
      detail: { mode, reason: String(reason || '') }
    }));
  }

  function openDB() {
    if (!detectIndexedDB()) {
      switchToFallback('indexedDB отсутствует');
      return Promise.reject(new Error('IndexedDB unavailable'));
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        switchToFallback(e);
        reject(e);
        return;
      }

      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('date', 'date');
          store.createIndex('type', 'type');
        }
      };

      req.onsuccess = () => resolve(req.result);

      req.onerror = () => {
        switchToFallback(req.error);
        reject(req.error);
      };

      req.onblocked = () => {
        switchToFallback('IndexedDB blocked');
        reject(new Error('IndexedDB blocked'));
      };
    });

    return dbPromise;
  }

  function getStore(txMode) {
    return openDB().then(db => db.transaction(STORE, txMode).objectStore(STORE));
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /* ---------- localStorage fallback ---------- */
  function lsGetAll() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      mode = 'memory';
      return Array.from(memoryStore.values());
    }
  }

  function lsSaveAll(files) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(files));
    } catch (e) {
      // Скорее всего, превышена квота (большие картинки) -> память
      mode = 'memory';
      memoryStore.clear();
      files.forEach(f => memoryStore.set(f.id, f));
      console.warn('[WordPoint DB] localStorage переполнен, режим: memory');
    }
  }

  const fallback = {
    async getAll() {
      if (mode === 'memory') return Array.from(memoryStore.values());
      return lsGetAll();
    },
    async get(id) {
      if (mode === 'memory') return memoryStore.get(id) || null;
      return lsGetAll().find(f => f.id === id) || null;
    },
    async put(file) {
      const id = file && file.id != null ? file.id : String(Date.now());
      const item = Object.assign({}, file, { id });
      if (mode === 'memory') {
        memoryStore.set(id, item);
        return id;
      }
      const files = lsGetAll();
      const idx = files.findIndex(f => f.id === id);
      if (idx >= 0) files[idx] = item;
      else files.push(item);
      lsSaveAll(files);
      return id;
    },
    async delete(id) {
      if (mode === 'memory') {
        memoryStore.delete(id);
        return;
      }
      lsSaveAll(lsGetAll().filter(f => f.id !== id));
    },
    async clear() {
      memoryStore.clear();
      try { localStorage.removeItem(LS_KEY); } catch (e) {}
    }
  };

  async function safeIDB(fn, fallbackFn) {
    if (mode !== 'indexeddb') return fallbackFn();
    try {
      return await fn();
    } catch (e) {
      switchToFallback(e);
      return fallbackFn();
    }
  }

  window.DB = {
    isAvailable() {
      return true; // с fallback хранилище доступно всегда
    },
    get mode() {
      return mode;
    },
    ready() {
      return openDB().catch(() => null);
    },

    getAll() {
      return safeIDB(async () => {
        const store = await getStore('readonly');
        return reqToPromise(store.getAll());
      }, () => fallback.getAll());
    },

    get(id) {
      return safeIDB(async () => {
        const store = await getStore('readonly');
        return reqToPromise(store.get(id));
      }, () => fallback.get(id));
    },

    put(file) {
      return safeIDB(async () => {
        const store = await getStore('readwrite');
        return reqToPromise(store.put(file));
      }, () => fallback.put(file));
    },

    add(file) {
      return this.put(file);
    },

    delete(id) {
      return safeIDB(async () => {
        const store = await getStore('readwrite');
        return reqToPromise(store.delete(id));
      }, () => fallback.delete(id));
    },

    clear() {
      return safeIDB(async () => {
        const store = await getStore('readwrite');
        return reqToPromise(store.clear());
      }, () => fallback.clear());
    },

    async save(file) {
      return this.put(file);
    },

    async load(id) {
      return this.get(id);
    }
  };

  // Проверка при старте
  if (!detectIndexedDB()) {
    switchToFallback('нет indexedDB');
  }
})();
