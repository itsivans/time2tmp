(function (root) {
  'use strict';
  const MAX_BYTES = 10 * 1024 * 1024;
  async function exportUser(db, uid, isCurrent, extraNon = {}) {
    const docs = {};
    for (const name of TimeData.COLLECTIONS) {
      docs[name] = [];
      let cursor = null;
      while (true) {
        if (!isCurrent(uid)) throw new Error('Sessione cambiata: backup annullato');
        let query = db.collection('users').doc(uid).collection(name).orderBy('__name__').limit(250);
        if (cursor) query = query.startAfter(cursor);
        const snapshot = await query.get({source: 'server'});
        if (!isCurrent(uid)) throw new Error('Sessione cambiata: backup annullato');
        for (const doc of snapshot.docs) docs[name].push({id: doc.id, data: doc.data()});
        if (Object.values(docs).reduce((sum, entries) => sum + entries.length, 0) > 10000) throw new Error('Backup troppo grande: esporta con uno strumento amministrativo');
        if (snapshot.docs.length < 250) break;
        cursor = snapshot.docs[snapshot.docs.length - 1];
      }
    }
    const result = {meta: {version: 2, scope: 'user:' + uid, collections: TimeData.COLLECTIONS, exportedAt: new Date().toISOString()}, docs, local: {extraNon: TimeData.extraNon(extraNon)}};
    if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_BYTES) throw new Error('Backup oltre il limite di 10 MB');
    return result;
  }
  async function restore(db, uid, prepared, {isCurrent, overwrite = false, onProgress = () => {}}) {
    if (!isCurrent(uid)) throw new Error('Accedi prima di importare');
    let written = 0, skipped = 0;
    for (let i = 0; i < prepared.documents.length; i += 100) {
      if (!isCurrent(uid)) throw new Error(`Sessione cambiata. Import parziale: ${written} documenti salvati.`);
      const chunk = prepared.documents.slice(i, i + 100);
      const count = await db.runTransaction(async transaction => {
        if (!isCurrent(uid)) throw new Error('Sessione cambiata');
        const refs = chunk.map(item => db.collection('users').doc(uid).collection(item.collection).doc(item.id));
        const existing = overwrite ? [] : await Promise.all(refs.map(ref => transaction.get(ref)));
        if (!isCurrent(uid)) throw new Error('Sessione cambiata');
        let count = 0;
        chunk.forEach((item, index) => {
          if (overwrite || !existing[index].exists) { transaction.set(refs[index], item.data); count++; }
        });
        return count;
      });
      written += count;
      skipped += chunk.length - count;
      onProgress({written, skipped, processed: i + chunk.length, total: prepared.documents.length});
    }
    if (!isCurrent(uid)) throw new Error('Sessione cambiata dopo l’importazione');
    return {written, skipped};
  }
  function csv(backup) {
    const cell = value => {
      let text = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    return '\ufeff' + [['data', 'attività', 'tag', 'direzione', 'luogo'], ...backup.docs.activities.map(item => [item.data.timestamp, item.data.activity, item.data.tag, item.data.direction, item.data.location])].map(row => row.map(cell).join(',')).join('\r\n');
  }
  root.BackupService = {MAX_BYTES, exportUser, restore, csv};
})(typeof window !== 'undefined' ? window : globalThis);
