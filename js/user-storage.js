/* Personal data is namespaced by UID. Disk storage requires a trusted device. */
(function (root) {
  'use strict';
  const PREFIX = 'tt_user:';
  const memory = new Map();
  function trusted() {
    try { return root.localStorage.getItem('tt_trusted_device') === 'true'; } catch (_) { return false; }
  }
  function key(name, uid) {
    if (typeof uid !== 'string' || !uid) throw new Error('Utente richiesto');
    return PREFIX + encodeURIComponent(uid) + ':' + name;
  }
  function get(name, uid, fallback = null) {
    const k = key(name, uid);
    try {
      const store = trusted() ? root.localStorage : root.sessionStorage;
      const value = store.getItem(k);
      return value === null ? (memory.has(k) ? memory.get(k) : fallback) : JSON.parse(value);
    } catch (_) { return memory.has(k) ? memory.get(k) : fallback; }
  }
  function set(name, uid, value) {
    const k = key(name, uid);
    memory.set(k, value);
    try { (trusted() ? root.localStorage : root.sessionStorage).setItem(k, JSON.stringify(value)); } catch (_) { /* memory fallback */ }
  }
  function clear(uid) {
    const prefix = key('', uid);
    for (const k of memory.keys()) if (k.startsWith(prefix)) memory.delete(k);
    for (const name of ['localStorage', 'sessionStorage']) {
      try {
        const store = root[name];
        for (let i = store.length - 1; i >= 0; i--) {
          const k = store.key(i);
          if (k && k.startsWith(prefix) && (!trusted() || !k.endsWith(':extra_non'))) store.removeItem(k);
        }
      } catch (_) { /* storage may be unavailable */ }
    }
  }
  // Old unscoped values cannot safely be assigned to the next user who logs in.
  try {
    root.localStorage.removeItem('tt_last_rec');
    root.localStorage.removeItem('timeNickname');
    const legacy = JSON.parse(root.localStorage.getItem('tt_extra_non_map') || '{}');
    for (const [uid, dates] of Object.entries(legacy)) {
      if (uid && dates && typeof dates === 'object') set('extra_non', uid, dates);
    }
    root.localStorage.removeItem('tt_extra_non_map');
  } catch (_) { /* corrupt legacy cache is never rendered */ }
  root.UserStorage = { get, set, clear, trusted, trustedAtStartup: trusted() };
})(typeof window !== 'undefined' ? window : globalThis);
