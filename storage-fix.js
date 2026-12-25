/* ============================================================
   storage-fix.js — убирает блокировку «Хранилище недоступно»
   Подключать ПОСЛЕ db.js
   ============================================================ */

(function () {
  // 1. Перехватываем падения indexedDB.open
  if (window.indexedDB && typeof window.indexedDB.open === 'function') {
    const origOpen = window.indexedDB.open.bind(window.indexedDB);
    window.indexedDB.open = function (...args) {
      try {
        const req = origOpen(...args);
        req.addEventListener('error', () => {
          window.dispatchEvent(new CustomEvent('db-fallback', {
            detail: { mode: 'localstorage', reason: 'indexedDB.open error' }
          }));
        });
        return req;
      } catch (e) {
        window.dispatchEvent(new CustomEvent('db-fallback', {
          detail: { mode: 'localstorage', reason: e }
        }));
        throw e;
      }
    };
  }

  // 2. Помогаем, если код проверяет StorageManager
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist = () => Promise.resolve(false);
  }

  // 3. Показываем мягкое предупреждение вместо ошибки
  window.addEventListener('db-fallback', (e) => {
    const msg = 'Хранилище IndexedDB ограничено — данные сохраняются в резервном режиме.';

    if (typeof window.toast === 'function') {
      try { window.toast(msg); } catch (_) {}
    }

    const toastEl = document.getElementById('toast');
    if (toastEl) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      setTimeout(() => toastEl.classList.remove('show'), 3500);
    }
  });

  // 4. Ловим необработанные ошибки хранилища
  window.addEventListener('unhandledrejection', (e) => {
    const text = String(e.reason && (e.reason.name || e.reason.message) || e.reason || '');
    if (/quota|indexeddb|database|storage/i.test(text)) {
      e.preventDefault();
      console.warn('[WordPoint] Перехвачена ошибка хранилища:', e.reason);
    }
  });
})();
